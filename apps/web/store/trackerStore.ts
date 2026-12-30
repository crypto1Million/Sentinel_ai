"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  Account, Caller, ChainKey, SAMPLE_ACCOUNTS, SAMPLE_CALLERS, SAMPLE_WALLETS, Wallet,
} from "@/components/trackers/data";

export type CustomSound = { name: string; src?: string; phrase?: string };

export type PositionView = {
  sort: "recent" | "pnl";
  show: "percent" | "value";
  hideClosed: boolean;
  hideLosers: boolean;
};

type TrackerState = {
  wallets: Wallet[];
  callers: Caller[];
  accounts: Account[];
  customSounds: CustomSound[];
  chains: ChainKey[];
  positionView: PositionView;
  keywords: string;
  addWallets: (list: Wallet[]) => number;
  updateWallet: (id: string, patch: Partial<Wallet>) => void;
  removeWallet: (id: string) => void;
  clearWallets: () => void;
  addCaller: (caller: Caller) => boolean;
  updateCaller: (id: string, patch: Partial<Caller>) => void;
  removeCaller: (id: string) => void;
  addAccounts: (list: Account[]) => number;
  updateAccount: (id: string, patch: Partial<Account>) => void;
  removeAccount: (id: string) => void;
  clearAccounts: () => void;
  addCustomSound: (sound: CustomSound) => void;
  toggleChain: (chain: ChainKey) => void;
  setPositionView: (patch: Partial<PositionView>) => void;
  setKeywords: (value: string) => void;
};

// EVM addresses are case-insensitive; Solana addresses are not.
const walletKey = (w: Wallet) =>
  `${w.chain}:${w.address.startsWith("0x") ? w.address.toLowerCase() : w.address}`;

const update = <T extends { id: string }>(list: T[], id: string, patch: Partial<T>) =>
  list.map((item) => (item.id === id ? { ...item, ...patch } : item));

export const useTrackerStore = create<TrackerState>()(
  persist(
    (set, get) => ({
      wallets: SAMPLE_WALLETS,
      callers: SAMPLE_CALLERS,
      accounts: SAMPLE_ACCOUNTS,
      customSounds: [],
      chains: [],
      positionView: { sort: "recent", show: "percent", hideClosed: false, hideLosers: false },
      keywords: "",

      addWallets: (list) => {
        const seen = new Set(get().wallets.map(walletKey));
        const fresh = list.filter((w) => !seen.has(walletKey(w)) && seen.add(walletKey(w)));
        set({ wallets: [...fresh, ...get().wallets] });
        return fresh.length;
      },
      updateWallet: (id, patch) => set((s) => ({ wallets: update(s.wallets, id, patch) })),
      removeWallet: (id) => set((s) => ({ wallets: s.wallets.filter((w) => w.id !== id) })),
      clearWallets: () => set({ wallets: [] }),

      addCaller: (caller) => {
        if (get().callers.some((c) => c.name.toLowerCase() === caller.name.toLowerCase())) return false;
        set((s) => ({ callers: [caller, ...s.callers] }));
        return true;
      },
      updateCaller: (id, patch) => set((s) => ({ callers: update(s.callers, id, patch) })),
      removeCaller: (id) => set((s) => ({ callers: s.callers.filter((c) => c.id !== id) })),

      addAccounts: (list) => {
        const seen = new Set(get().accounts.map((a) => a.handle.toLowerCase()));
        const fresh = list.filter((a) => !seen.has(a.handle.toLowerCase()) && seen.add(a.handle.toLowerCase()));
        set((s) => ({ accounts: [...fresh, ...s.accounts] }));
        return fresh.length;
      },
      updateAccount: (id, patch) => set((s) => ({ accounts: update(s.accounts, id, patch) })),
      removeAccount: (id) => set((s) => ({ accounts: s.accounts.filter((a) => a.id !== id) })),
      clearAccounts: () => set({ accounts: [] }),

      addCustomSound: (sound) =>
        set((s) => ({ customSounds: [...s.customSounds.filter((c) => c.name !== sound.name), sound] })),
      toggleChain: (chain) =>
        set((s) => ({
          chains: s.chains.includes(chain) ? s.chains.filter((c) => c !== chain) : [...s.chains, chain],
        })),
      setPositionView: (patch) => set((s) => ({ positionView: { ...s.positionView, ...patch } })),
      setKeywords: (keywords) => set({ keywords }),
    }),
    { name: "sentinel-trackers", version: 1 },
  ),
);
