"use client";

// Keeps the chain switch in the top bar and the chain icons of the wallet tracker in step.

import { useEffect } from "react";
import { useChainStore } from "@/store/chainStore";
import { useTrackerStore } from "@/store/trackerStore";
import { CHAINS, ChainKey } from "./data";

/** A click on a chain icon: show or hide that chain, and point the top switch at the newest one. */
export function pickChain(chain: ChainKey) {
  const { chains } = useTrackerStore.getState();
  const { selectedChain, setSelectedChain } = useChainStore.getState();
  const wasOn = chains.includes(chain);
  const next = wasOn ? chains.filter((c) => c !== chain) : [...chains, chain];
  const follow = !wasOn ? chain : selectedChain === chain ? next[next.length - 1] : undefined;

  useTrackerStore.setState({ chains: next, ...(follow ? { syncedChain: follow } : {}) });
  if (follow) setSelectedChain(follow);
}

/** A change in the top switch: show that chain in the tracker. */
export function useChainSync() {
  const selected = useChainStore((s) => s.selectedChain);
  useEffect(() => {
    const { syncedChain } = useTrackerStore.getState();
    if (syncedChain === selected) return;
    const known = CHAINS.find((c) => c.id === selected);
    // On the very first visit, keep showing all chains.
    useTrackerStore.setState({ syncedChain: selected, ...(syncedChain ? { chains: known ? [known.id] : [] } : {}) });
  }, [selected]);
}
