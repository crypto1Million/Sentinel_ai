"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { Account, Caller, ChainKey, Wallet, walletKey } from "@/components/trackers/data";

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
  kolOnly: boolean;
  myWallet: { chain: ChainKey; address: string } | null;
  toggleChain: (chain: ChainKey) => void;
  setKolOnly: (value: boolean) => void;
  setMyWallet: (wallet: TrackerState["myWallet"]) => void;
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
  setPositionView: (patch: Partial<PositionView>) => void;
  setKeywords: (value: string) => void;
};

const keyOf = (w: Wallet | Caller) => walletKey(w.chain, w.address);

// Version 1 shipped with made-up wallets, callers and handles. Drop them so the
// API is never asked about them.
const SAMPLE_ID = /^[wca]\d$/;
const SAMPLE_HANDLES = ["sample_bigacct", "demo_dev", "demo_trader", "sample_news", "demo_founder", "test_whalewatch", "sample_builder"];

function migrate(saved: unknown): TrackerState {
  const old = saved as TrackerState;
  return {
    ...old,
    wallets: (old.wallets ?? []).filter((w) => !SAMPLE_ID.test(w.id))
      .map(({ id, name, address, chain, addedAt, buySound, sellSound }) => ({ id, name, address, chain, addedAt, buySound, sellSound })),
    callers: (old.callers ?? []).filter((c) => !SAMPLE_ID.test(c.id) && c.address),
    accounts: (old.accounts ?? []).filter((a) => !SAMPLE_ID.test(a.id) && !SAMPLE_HANDLES.includes(a.handle)),
  };
}

const update = <T extends { id: string }>(list: T[], id: string, patch: Partial<T>) =>
  list.map((item) => (item.id === id ? { ...item, ...patch } : item));

export const useTrackerStore = create<TrackerState>()(
  persist(
    (set, get) => ({
      wallets: [],
      callers: [],
      accounts: [],
      customSounds: [],
      chains: [],
      positionView: { sort: "recent", show: "percent", hideClosed: false, hideLosers: false },
      keywords: "",
      kolOnly: false,
      myWallet: null,
      toggleChain: (chain) =>
        set((s) => ({
          chains: s.chains.includes(chain) ? s.chains.filter((c) => c !== chain) : [...s.chains, chain],
        })),
      setKolOnly: (kolOnly) => set({ kolOnly }),
      setMyWallet: (myWallet) => set({ myWallet }),

      addWallets: (list) => {
        const seen = new Set(get().wallets.map(keyOf));
        const fresh = list.filter((w) => !seen.has(keyOf(w)) && seen.add(keyOf(w)));
        set({ wallets: [...fresh, ...get().wallets] });
        return fresh.length;
      },
      updateWallet: (id, patch) => set((s) => ({ wallets: update(s.wallets, id, patch) })),
      removeWallet: (id) => set((s) => ({ wallets: s.wallets.filter((w) => w.id !== id) })),
      clearWallets: () => set({ wallets: [] }),

      addCaller: (caller) => {
        if (get().callers.some((c) => keyOf(c) === keyOf(caller))) return false;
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
      setPositionView: (patch) => set((s) => ({ positionView: { ...s.positionView, ...patch } })),
      setKeywords: (keywords) => set({ keywords }),
    }),
    { name: "sentinel-trackers", version: 2, migrate },
  ),
);
