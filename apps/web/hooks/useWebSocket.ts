"use client";

import { useEffect } from "react";

import { getAccessToken } from "@/lib/auth/auth";

import {
  useRealtimeStore,
  type RealtimeEvent,
  type RealtimeChannel,
  type ConnectionStatus,
} from "@/store/realtimeStore";

// ==================================================
// CONFIGURATION
// ==================================================

const RECONNECT_BASE_MS = 1000;
const RECONNECT_MAX_MS = 30000;

const STABLE_CONNECTION_MS = 10000;

const CHANNELS: RealtimeChannel[] = [
  "tokens",
  "wallets",
  "scores",
];

const CURSOR_PATTERN = /^[0-9]+-[0-9]+$/;

// ==================================================
// WEBSOCKET URL
// ==================================================

function resolveEventsUrl(): URL {

  const configuredUrl =
    process.env.NEXT_PUBLIC_WS_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:8000";

  const url = new URL(
    configuredUrl,
    window.location.origin,
  );

  // HTTP -> WS
  if (url.protocol === "https:") {
    url.protocol = "wss:";
  } else if (url.protocol === "http:") {
    url.protocol = "ws:";
  }

  if (
    url.protocol !== "ws:" &&
    url.protocol !== "wss:"
  ) {
    throw new Error(
      "Invalid WebSocket protocol",
    );
  }

  // Normalize endpoint.
  if (!url.pathname.endsWith("/ws/events")) {
    url.pathname =
      `${url.pathname.replace(/\/+$/, "")}/ws/events`;
  }

  // Do not inherit old query parameters.
  url.search = "";
  url.hash = "";

  return url;
}

// ==================================================
// AUTHENTICATED REALTIME TICKET
// ==================================================

async function requestRealtimeTicket(
  signal: AbortSignal,
): Promise<string> {

  const accessToken = getAccessToken();

  if (!accessToken) {
    throw new Error(
      "Authentication required",
    );
  }

  const apiOrigin =
    process.env.NEXT_PUBLIC_API_URL ||
    "http://localhost:8000";

  const ticketUrl = new URL(
    "/realtime/ticket",
    apiOrigin,
  );

  const response = await fetch(
    ticketUrl,
    {
      method: "POST",

      headers: {
        Authorization: `Bearer ${accessToken}`,
      },

      cache: "no-store",

      signal,
    },
  );

  if (!response.ok) {
    throw new Error(
      `Realtime ticket failed: ${response.status}`,
    );
  }

  const body = await response.json() as {
    ticket?: unknown;
  };

  if (
    typeof body.ticket !== "string" ||
    !body.ticket.trim()
  ) {
    throw new Error(
      "Invalid realtime ticket response",
    );
  }

  return body.ticket;
}

// ==================================================
// EVENT VALIDATION
// ==================================================

function isRecord(
  value: unknown,
): value is Record<string, unknown> {

  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value)
  );
}

function isRealtimeEvent(
  value: unknown,
): value is RealtimeEvent {

  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.event_id === "string" &&
    typeof value.event_type === "string" &&
    typeof value.entity_type === "string" &&
    typeof value.entity_id === "string" &&
    typeof value.source === "string" &&
    typeof value.observed_at === "string" &&
    isRecord(value.payload) &&
    (
      value.chain === null ||
      typeof value.chain === "string"
    ) &&
    typeof value.version === "number" &&
    Number.isInteger(value.version)
  );
}

// ==================================================
// CONNECTION STATUS HELPERS
// ==================================================

function updateConnectionStatus(
  status: ConnectionStatus,
): void {

  const store = useRealtimeStore.getState();

  CHANNELS.forEach((channel) => {
    store.setConnectionStatus(
      channel,
      status,
    );
  });
}

function updateReconnectAttempts(
  attempts: number,
): void {

  const store = useRealtimeStore.getState();

  CHANNELS.forEach((channel) => {
    store.setReconnectAttempts(
      channel,
      attempts,
    );
  });
}

// ==================================================
// EVENT ROUTING
// ==================================================

function routeEvent(
  event: RealtimeEvent,
): void {

  const store = useRealtimeStore.getState();

  // ----------------------------------------------
  // ALERTS
  // ----------------------------------------------

  if (event.event_type === "alert.created") {
    store.addAlert(event);
    return;
  }

  // ----------------------------------------------
  // WALLETS
  // ----------------------------------------------

  if (
    event.event_type.startsWith("wallet.") ||
    event.entity_type === "wallet"
  ) {
    store.applyEvent(
      "wallets",
      event,
    );

    return;
  }

  // ----------------------------------------------
  // SCORES
  // ----------------------------------------------

  if (
    event.event_type.startsWith("score.") ||
    event.entity_type === "score"
  ) {
    store.applyEvent(
      "scores",
      event,
    );

    return;
  }

  // ----------------------------------------------
  // TOKENS
  // ----------------------------------------------

  if (
    event.event_type.startsWith("token.") ||
    event.entity_type === "token"
  ) {
    store.applyEvent(
      "tokens",
      event,
    );

    return;
  }

  // Unsupported entities, such as pool and launchpad
  // events, must not be incorrectly rendered as tokens.
}

// ==================================================
// MAIN WEBSOCKET HOOK
// ==================================================

export function useWebSocket(): void {

  useEffect(() => {

    let socket: WebSocket | null = null;

    let reconnectTimer:
      ReturnType<typeof setTimeout> | undefined;

    let stableTimer:
      ReturnType<typeof setTimeout> | undefined;

    let reconnectAttempt = 0;

    let connecting = false;

    let disposed = false;

    let ticketController: AbortController | null = null;

    // Redis Stream cursor from the last received event.
    let lastEventCursor: string | null = null;

    // ----------------------------------------------
    // RECONNECT SCHEDULER
    // ----------------------------------------------

    const scheduleReconnect = (): void => {

      if (
        disposed ||
        reconnectTimer !== undefined
      ) {
        return;
      }

      const exponentialDelay = Math.min(
        RECONNECT_BASE_MS *
          2 ** Math.min(reconnectAttempt, 6),

        RECONNECT_MAX_MS,
      );

      // Small jitter prevents synchronized reconnects.
      const jitteredDelay = Math.round(
        exponentialDelay *
          (0.85 + Math.random() * 0.3),
      );

      const delay = Math.min(
        jitteredDelay,
        RECONNECT_MAX_MS,
      );

      reconnectAttempt += 1;

      updateReconnectAttempts(
        reconnectAttempt,
      );

      reconnectTimer = setTimeout(() => {

        reconnectTimer = undefined;

        void connect();

      }, delay);
    };

    // ----------------------------------------------
    // HANDLE INCOMING EVENT
    // ----------------------------------------------

    const handleEvent = (
      event: RealtimeEvent,
    ): void => {

      // Save the Redis stream cursor before routing.
      if (
        typeof event.stream_cursor === "string" &&
        CURSOR_PATTERN.test(event.stream_cursor)
      ) {
        lastEventCursor = event.stream_cursor;
      }

      routeEvent(event);
    };

    // ----------------------------------------------
    // CONNECT
    // ----------------------------------------------

    const connect = async (): Promise<void> => {

      if (
        disposed ||
        connecting
      ) {
        return;
      }

      connecting = true;

      updateConnectionStatus(
        reconnectAttempt === 0
          ? "connecting"
          : "reconnecting",
      );

      const controller = new AbortController();

      ticketController = controller;

      try {

        // ----------------------------------------
        // REQUEST SHORT-LIVED TICKET
        // ----------------------------------------

        const ticket = await requestRealtimeTicket(
          controller.signal,
        );

        if (
          ticketController === controller
        ) {
          ticketController = null;
        }

        if (disposed) {
          return;
        }

        // ----------------------------------------
        // BUILD WEBSOCKET URL
        // ----------------------------------------

        const url = resolveEventsUrl();

        url.searchParams.set(
          "ticket",
          ticket,
        );

        // Resume Redis Stream after reconnect.
        if (
          lastEventCursor &&
          CURSOR_PATTERN.test(lastEventCursor)
        ) {
          url.searchParams.set(
            "last_id",
            lastEventCursor,
          );
        }

        // ----------------------------------------
        // OPEN CONNECTION
        // ----------------------------------------

        const currentSocket = new WebSocket(
          url.toString(),
        );

        socket = currentSocket;

        // ----------------------------------------
        // CONNECTED
        // ----------------------------------------

        currentSocket.onopen = () => {

          if (disposed) {
            currentSocket.close();
            return;
          }

          updateConnectionStatus("live");

          // Only reset backoff after a stable
          // connection, not immediately on open.
          if (stableTimer !== undefined) {
            clearTimeout(stableTimer);
          }

          stableTimer = setTimeout(() => {

            reconnectAttempt = 0;

            updateReconnectAttempts(0);

            stableTimer = undefined;

          }, STABLE_CONNECTION_MS);
        };

        // ----------------------------------------
        // RECEIVE EVENTS
        // ----------------------------------------

        currentSocket.onmessage = (
          message: MessageEvent<string>,
        ) => {

          let parsed: unknown;

          try {
            parsed = JSON.parse(message.data);
          } catch {
            return;
          }

          if (isRealtimeEvent(parsed)) {
            handleEvent(parsed);
          }
        };

        // ----------------------------------------
        // SOCKET ERROR
        // ----------------------------------------

        currentSocket.onerror = () => {

          if (!disposed) {
            updateConnectionStatus(
              "reconnecting",
            );
          }
        };

        // ----------------------------------------
        // SOCKET CLOSED
        // ----------------------------------------

        currentSocket.onclose = () => {

          if (stableTimer !== undefined) {
            clearTimeout(stableTimer);
            stableTimer = undefined;
          }

          if (socket === currentSocket) {
            socket = null;
          }

          if (disposed) {
            return;
          }

          updateConnectionStatus(
            "reconnecting",
          );

          scheduleReconnect();
        };

      } catch (error) {

        if (!disposed) {

          console.error(
            "[SentinelAI] Realtime connection failed:",
            error,
          );

          updateConnectionStatus(
            "reconnecting",
          );

          scheduleReconnect();
        }

      } finally {

        if (
          ticketController === controller
        ) {
          ticketController = null;
        }

        connecting = false;
      }
    };

    // ----------------------------------------------
    // START CONNECTION
    // ----------------------------------------------

    void connect();

    // ----------------------------------------------
    // CLEANUP
    // ----------------------------------------------

    return () => {

      disposed = true;

      // Cancel pending ticket request.
      if (ticketController) {
        ticketController.abort();
        ticketController = null;
      }

      // Cancel reconnect timer.
      if (reconnectTimer !== undefined) {
        clearTimeout(reconnectTimer);
        reconnectTimer = undefined;
      }

      // Cancel stable connection timer.
      if (stableTimer !== undefined) {
        clearTimeout(stableTimer);
        stableTimer = undefined;
      }

      // Close active WebSocket.
      if (socket) {

        socket.onopen = null;
        socket.onmessage = null;
        socket.onerror = null;
        socket.onclose = null;

        socket.close(
          1000,
          "Realtime provider unmounted",
        );

        socket = null;
      }

      updateConnectionStatus("offline");

      updateReconnectAttempts(0);
    };

  }, []);
}
