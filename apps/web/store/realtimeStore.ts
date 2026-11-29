
"use client";

import { create } from "zustand";

// ==================================================
// TYPES
// ==================================================

export type RealtimeChannel =
  | "tokens"
  | "wallets"
  | "scores";

export type ConnectionStatus =
  | "connecting"
  | "live"
  | "reconnecting"
  | "offline";

export interface RealtimeEvent<
  T = Record<string, unknown>
> {
  event_id: string;
  event_type: string;

  entity_type: string;
  entity_id: string;

  chain: string | null;

  payload: T;

  source: string;
  source_id: string | null;

  observed_at: string;
  received_at?: string;
  processed_at: string | null;

  chain_position?: {
    block_number?: number | null;
    block_hash?: string | null;
    slot?: number | null;
    transaction_hash?: string | null;
    transaction_signature?: string | null;
    instruction_index?: number | null;
    log_index?: number | null;
    commitment?: string | null;
  } | null;

  evidence?: Array<{
    type: string;
    value: string;
    source?: string | null;
    verified?: boolean;
  }>;

  parser_name?: string | null;
  parser_version?: string | null;

  model_name?: string | null;
  model_version?: string | null;

  stream_cursor?: string | null;
  parent_event_ids?: string[];

  status: string;
  version: number;

  age_ms?: number;
}

// ==================================================
// CANONICAL ENTITY STATE
// ==================================================

export interface RealtimeEntityState {
  entityId: string;

  chain: string | null;

  values: Record<string, unknown>;

  eventId: string;

  observedAt: string;

  version: number;

  source: string;
}

// ==================================================
// STORE INTERFACE
// ==================================================

interface RealtimeStore {
  connections: Record<
    RealtimeChannel,
    ConnectionStatus
  >;

  lastEventAt: Record<
    RealtimeChannel,
    number | null
  >;

  reconnectAttempts: Record<
    RealtimeChannel,
    number
  >;

  tokens: Record<
    string,
    RealtimeEntityState
  >;

  wallets: Record<
    string,
    RealtimeEntityState
  >;

  scores: Record<
    string,
    RealtimeEntityState
  >;

  alerts: RealtimeEvent[];

  recentEventIds: string[];

  setConnectionStatus: (
    channel: RealtimeChannel,
    status: ConnectionStatus,
  ) => void;

  setReconnectAttempts: (
    channel: RealtimeChannel,
    attempts: number,
  ) => void;

  applyEvent: (
    channel: RealtimeChannel,
    event: RealtimeEvent,
  ) => void;

  addAlert: (
    event: RealtimeEvent,
  ) => void;

  reset: () => void;
}

// ==================================================
// CONSTANTS
// ==================================================

const MAX_RECENT_EVENTS = 5000;
const MAX_ALERTS = 200;

// ==================================================
// ENTITY KEY
// ==================================================

function normalizeChain(
  chain: string | null | undefined,
): string {
  return chain?.trim().toLowerCase() || "unknown";
}

export function getRealtimeEntityKey(
  chain: string | null | undefined,
  entityId: string,
): string {
  return `${normalizeChain(chain)}:${entityId}`;
}

// ==================================================
// OBJECT VALIDATION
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

// ==================================================
// PATCH EXTRACTION
// ==================================================

function extractPatch(
  payload: Record<string, unknown>,
): Record<string, unknown> {

  // Supported nested canonical patch formats.
  const candidates = [
    payload.patch,
    payload.values,
    payload.state,
  ];

  for (const candidate of candidates) {
    if (isRecord(candidate)) {
      return candidate;
    }
  }

  // Backend StateProcessor currently publishes
  // canonical token values directly in payload.
  return payload;
}

// ==================================================
// EVENT ORDERING
// ==================================================

function isNewerEvent(
  current: RealtimeEntityState | undefined,
  event: RealtimeEvent,
): boolean {

  if (!current) {
    return true;
  }

  const incomingVersion = Number.isFinite(event.version)
    ? event.version
    : 0;

  if (incomingVersion > current.version) {
    return true;
  }

  if (incomingVersion < current.version) {
    return false;
  }

  // If versions are equal, use observation time.
  const incomingTime = Date.parse(event.observed_at);
  const currentTime = Date.parse(current.observedAt);

  if (
    Number.isFinite(incomingTime) &&
    Number.isFinite(currentTime)
  ) {
    return incomingTime > currentTime;
  }

  return event.observed_at > current.observedAt;
}

// ==================================================
// ENTITY MERGING
// ==================================================

function mergeEntity(
  current: RealtimeEntityState | undefined,
  event: RealtimeEvent,
): RealtimeEntityState {

  const payload = isRecord(event.payload)
    ? event.payload
    : {};

  const patch = extractPatch(payload);

  return {
    entityId: event.entity_id,

    chain: event.chain
      ? normalizeChain(event.chain)
      : current?.chain ?? null,

    values: {
      ...(current?.values ?? {}),
      ...patch,
    },

    eventId: event.event_id,

    observedAt: event.observed_at,

    version: event.version,

    source: event.source || "unknown",
  };
}

// ==================================================
// RECENT EVENT TRACKING
// ==================================================

function appendRecentEvent(
  current: string[],
  eventId: string,
): string[] {
  return [
    ...current,
    eventId,
  ].slice(-MAX_RECENT_EVENTS);
}

// ==================================================
// INITIAL STATE
// ==================================================

const initialConnections = (): Record<
  RealtimeChannel,
  ConnectionStatus
> => ({
  tokens: "offline",
  wallets: "offline",
  scores: "offline",
});

const initialEventTimes = (): Record<
  RealtimeChannel,
  number | null
> => ({
  tokens: null,
  wallets: null,
  scores: null,
});

const initialReconnectAttempts = (): Record<
  RealtimeChannel,
  number
> => ({
  tokens: 0,
  wallets: 0,
  scores: 0,
});

// ==================================================
// ZUSTAND STORE
// ==================================================

export const useRealtimeStore =
  create<RealtimeStore>((set) => ({

    connections: initialConnections(),

    lastEventAt: initialEventTimes(),

    reconnectAttempts: initialReconnectAttempts(),

    tokens: {},

    wallets: {},

    scores: {},

    alerts: [],

    recentEventIds: [],

    // ----------------------------------------------
    // CONNECTION STATUS
    // ----------------------------------------------

    setConnectionStatus: (
      channel,
      status,
    ) => {

      set((state) => {
        if (state.connections[channel] === status) {
          return state;
        }

        return {
          connections: {
            ...state.connections,
            [channel]: status,
          },
        };
      });
    },

    // ----------------------------------------------
    // RECONNECTION ATTEMPTS
    // ----------------------------------------------

    setReconnectAttempts: (
      channel,
      attempts,
    ) => {

      set((state) => ({
        reconnectAttempts: {
          ...state.reconnectAttempts,
          [channel]: Math.max(0, attempts),
        },
      }));
    },

    // ----------------------------------------------
    // APPLY CANONICAL EVENT
    // ----------------------------------------------

    applyEvent: (
      channel,
      event,
    ) => {

      set((state) => {

        // Alerts use addAlert().
        if (event.event_type === "alert.created") {
          return state;
        }

        // ----------------------------------------
        // DEDUPLICATION
        // ----------------------------------------

        if (
          state.recentEventIds.includes(event.event_id)
        ) {
          return state;
        }

        const nextRecentIds = appendRecentEvent(
          state.recentEventIds,
          event.event_id,
        );

        // ----------------------------------------
        // CONSISTENT COMPOSITE KEY
        // ----------------------------------------

        const entityKey = getRealtimeEntityKey(
          event.chain,
          event.entity_id,
        );

        const collection =
          channel === "tokens"
            ? state.tokens
            : channel === "wallets"
              ? state.wallets
              : state.scores;

        const current = collection[entityKey];

        // ----------------------------------------
        // OLD EVENT PROTECTION
        // ----------------------------------------

        if (!isNewerEvent(current, event)) {
          return {
            ...state,
            recentEventIds: nextRecentIds,
          };
        }

        // ----------------------------------------
        // MERGE CANONICAL ENTITY
        // ----------------------------------------

        const nextEntity = mergeEntity(
          current,
          event,
        );

        // ----------------------------------------
        // UPDATE CORRECT COLLECTION
        // ----------------------------------------

        const nextEventTimes = {
          ...state.lastEventAt,
          [channel]: Date.now(),
        };

        if (channel === "tokens") {
          return {
            ...state,

            tokens: {
              ...state.tokens,
              [entityKey]: nextEntity,
            },

            lastEventAt: nextEventTimes,

            recentEventIds: nextRecentIds,
          };
        }

        if (channel === "wallets") {
          return {
            ...state,

            wallets: {
              ...state.wallets,
              [entityKey]: nextEntity,
            },

            lastEventAt: nextEventTimes,

            recentEventIds: nextRecentIds,
          };
        }

        return {
          ...state,

          scores: {
            ...state.scores,
            [entityKey]: nextEntity,
          },

          lastEventAt: nextEventTimes,

          recentEventIds: nextRecentIds,
        };
      });
    },

    // ----------------------------------------------
    // ALERT HANDLING
    // ----------------------------------------------

    addAlert: (event) => {

      set((state) => {

        if (
          state.recentEventIds.includes(event.event_id)
        ) {
          return state;
        }

        return {
          ...state,

          alerts: [
            event,
            ...state.alerts,
          ].slice(0, MAX_ALERTS),

          recentEventIds: appendRecentEvent(
            state.recentEventIds,
            event.event_id,
          ),
        };
      });
    },

    // ----------------------------------------------
    // RESET
    // ----------------------------------------------

    reset: () => {

      set({
        connections: initialConnections(),

        lastEventAt: initialEventTimes(),

        reconnectAttempts: initialReconnectAttempts(),

        tokens: {},

        wallets: {},

        scores: {},

        alerts: [],

        recentEventIds: [],
      });
    },
  }));
