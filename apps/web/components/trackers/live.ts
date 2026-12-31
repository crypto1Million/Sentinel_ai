"use client";

// Loads Trackers data from the API on a timer and rings the chosen sounds for new items.

import { useEffect, useRef } from "react";
import { create } from "zustand";
import { useTrackerStore } from "@/store/trackerStore";
import { Callout, Position, Post, SourceStatus, Trade, WalletLive, walletKey } from "./data";
import { playSound } from "./shared";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

type Feed = "status" | "wallets" | "trades" | "posts" | "callouts" | "positions";

type LiveState = {
  offline: boolean;
  status: SourceStatus | null;
  wallets: Record<string, WalletLive>;
  trades: Trade[] | null; // null means still loading
  posts: Post[] | null;
  calls: Callout[] | null; // everyone's callouts
  myCalls: Callout[]; // callouts from tracked callers
  positions: Position[] | null;
  errors: Partial<Record<Feed, string>>;
};

export const useLiveStore = create<LiveState>(() => ({
  offline: false, status: null, wallets: {}, trades: null, posts: null, calls: null, myCalls: [], positions: null, errors: {},
}));

async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(`${API_URL}/trackers${path}`, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : undefined);
  if (!response.ok) throw new Error(`The API returned HTTP ${response.status}.`);
  return response.json() as Promise<T>;
}

const setError = (feed: Feed, message?: string) =>
  useLiveStore.setState((s) => ({ errors: { ...s.errors, [feed]: message } }));

const chunks = <T,>(list: T[], size: number) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, i * size + size));

/** Runs `load` now and then every `every` ms, and again whenever `key` changes. */
function usePoll(feed: Feed, key: string, every: number, load: (alive: () => boolean) => Promise<void>) {
  const latest = useRef(load);
  latest.current = load;
  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const alive = () => !stopped;
    const tick = async () => {
      try {
        await latest.current(alive);
        if (alive()) useLiveStore.setState({ offline: false });
      } catch (error) {
        if (alive()) {
          // fetch throws TypeError when the server cannot be reached at all.
          if (error instanceof TypeError) useLiveStore.setState({ offline: true });
          else setError(feed, (error as Error).message);
        }
      }
      if (alive()) timer = setTimeout(tick, every);
    };
    void tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [feed, key, every]);
}

/**
 * Returns the items that appeared since the last load. The first load of a
 * source (wallet, handle, caller) is silent, and so is anything old.
 */
function useNewItems<T extends { id: string; at: number }>() {
  const seen = useRef(new Map<string, { since: number; ids: Set<string> }>());
  return (items: T[], sources: string[], sourceOf: (item: T) => string) => {
    const fresh = items.filter((item) => {
      const known = seen.current.get(sourceOf(item));
      return known && !known.ids.has(item.id) && item.at >= known.since - 120_000;
    });
    for (const source of sources) {
      if (!seen.current.has(source)) seen.current.set(source, { since: Date.now(), ids: new Set() });
    }
    for (const item of items) seen.current.get(sourceOf(item))?.ids.add(item.id);
    return fresh;
  };
}

function ring(sounds: string[]) {
  const custom = useTrackerStore.getState().customSounds;
  sounds.filter((s) => s !== "None").slice(0, 3).forEach((sound, i) => setTimeout(() => playSound(sound, custom), i * 450));
}

export function useTrackerPolling() {
  const wallets = useTrackerStore((s) => s.wallets);
  const accounts = useTrackerStore((s) => s.accounts);
  const callers = useTrackerStore((s) => s.callers);
  const chains = useTrackerStore((s) => s.chains);
  const kolOnly = useTrackerStore((s) => s.kolOnly);
  const mine = useTrackerStore((s) => s.myWallet);

  const refs = wallets.map(({ chain, address }) => ({ chain, address }));
  const handles = accounts.map((a) => a.handle);
  const callerRefs = callers.map(({ chain, address }) => ({ chain, address }));
  const newTrades = useNewItems<Trade>();
  const newPosts = useNewItems<Post>();
  const newCalls = useNewItems<Callout>();

  useEffect(() => { useLiveStore.setState({ positions: null }); }, [mine]);
  // After adding the first wallet or handle, say "Loading" rather than "nothing found".
  useEffect(() => { if (!useLiveStore.getState().trades?.length) useLiveStore.setState({ trades: null }); }, [wallets]);
  useEffect(() => { if (!useLiveStore.getState().posts?.length) useLiveStore.setState({ posts: null }); }, [accounts.length]);

  usePoll("status", "", 30_000, async (alive) => {
    const status = await api<SourceStatus>("/status");
    if (alive()) useLiveStore.setState({ status });
  });

  usePoll("wallets", JSON.stringify(refs), 30_000, async (alive) => {
    const results = await Promise.all(chunks(refs, 30).map((part) =>
      api<{ wallets: WalletLive[]; errors: { message: string }[] }>("/wallets", { wallets: part })));
    if (!alive()) return;
    useLiveStore.setState({
      wallets: Object.fromEntries(results.flatMap((r) => r.wallets).map((w) => [walletKey(w.chain, w.address), w])),
    });
    setError("wallets", results.flatMap((r) => r.errors)[0]?.message);
  });

  usePoll("trades", JSON.stringify(refs), 20_000, async (alive) => {
    const results = await Promise.all(chunks(refs, 30).map((part) =>
      api<{ trades: Trade[]; errors: { message: string }[] }>("/trades", { wallets: part })));
    if (!alive()) return;
    const trades = results.flatMap((r) => r.trades).sort((a, b) => b.at - a.at);
    useLiveStore.setState({ trades });
    setError("trades", results.flatMap((r) => r.errors)[0]?.message);

    const byKey = new Map(wallets.map((w) => [walletKey(w.chain, w.address), w]));
    const fresh = newTrades(trades, [...byKey.keys()], (t) => walletKey(t.chain, t.wallet));
    ring(fresh.map((t) => {
      const wallet = byKey.get(walletKey(t.chain, t.wallet));
      return (t.side === "buy" ? wallet?.buySound : wallet?.sellSound) ?? "None";
    }));
  });

  usePoll("posts", JSON.stringify(handles), 60_000, async (alive) => {
    const results = await Promise.all(chunks(handles, 50).map((part) =>
      api<{ posts: Post[]; errors: string[] }>("/posts", { handles: part })));
    if (!alive()) return;
    const posts = results.flatMap((r) => r.posts).sort((a, b) => b.at - a.at);
    useLiveStore.setState({ posts });
    setError("posts", results.flatMap((r) => r.errors)[0]);

    const byHandle = new Map(accounts.map((a) => [a.handle.toLowerCase(), a]));
    const fresh = newPosts(posts, [...byHandle.keys()], (p) => p.handle.toLowerCase());
    ring(fresh.map((p) => {
      const account = byHandle.get(p.handle.toLowerCase());
      return account?.events.includes(p.type) ? account.sound : "None";
    }));
  });

  usePoll("callouts", JSON.stringify([callerRefs, chains, kolOnly]), 30_000, async (alive) => {
    const parts = callerRefs.length ? chunks(callerRefs, 10) : [[]];
    const results = await Promise.all(parts.map((part) =>
      api<{ feed: Callout[]; mine: Callout[]; errors: string[] }>("/callouts", { chains, kol_only: kolOnly, callers: part })));
    if (!alive()) return;
    const myCalls = results.flatMap((r) => r.mine).sort((a, b) => b.at - a.at);
    useLiveStore.setState({ calls: results[0].feed, myCalls });
    setError("callouts", results.flatMap((r) => r.errors)[0]);

    const byKey = new Map(callers.map((c) => [walletKey(c.chain, c.address), c]));
    const fresh = newCalls(myCalls, [...byKey.keys()], (c) => walletKey(c.chain, c.wallet));
    ring(fresh.map((c) => byKey.get(walletKey(c.chain, c.wallet))?.sound ?? "None"));
  });

  usePoll("positions", JSON.stringify(mine), 60_000, async (alive) => {
    if (!mine) {
      useLiveStore.setState({ positions: [] });
      return;
    }
    const result = await api<{ positions: Position[]; errors: { message: string }[] }>("/positions", mine);
    if (!alive()) return;
    useLiveStore.setState({ positions: result.positions });
    setError("positions", result.errors[0]?.message);
  });
}
