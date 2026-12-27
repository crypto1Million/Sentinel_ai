"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { emptyFilters, Filters } from "@/components/arena/filters";
import type { Stage } from "@/components/arena/types";

export type FeeSide = { slippage: string; priority: string; bribe: string };
export type Preset = { buy: string; buySide: FeeSide; sellSide: FeeSide };

/** Sentinel platform fee. Fixed, not user-editable. The backend must charge the same rate. */
export const PLATFORM_FEE_PERCENT = 1;

export const DISPLAY_OPTIONS = {
  metricsSize: ["Small", "Large"],
  socialsSize: ["Small", "Default", "Large", "XL"],
  tables: ["Merged", "Spaced"],
  searchBar: ["Hide", "Show"],
  imageShape: ["Square", "Circle"],
  progress: ["Ring", "Bar"],
  volume: ["Beside", "Beneath"],
  marketCap: ["Precise", "Rounded"],
  bondingHover: ["Hide", "Show"],
} as const;

export type Display = Record<keyof typeof DISPLAY_OPTIONS, string>;

const defaultDisplay: Display = {
  metricsSize: "Large", socialsSize: "Default", tables: "Merged", searchBar: "Show",
  imageShape: "Square", progress: "Ring", volume: "Beside", marketCap: "Precise", bondingHover: "Show",
};

const side = (): FeeSide => ({ slippage: "20", priority: "0.001", bribe: "0.001" });
const preset = (): Preset => ({ buy: "0", buySide: side(), sellSide: side() });

type ArenaState = {
  filters: Record<Stage, Filters>;
  display: Display;
  presets: Preset[];
  activePreset: Record<Stage, number>;
  setFilters: (stage: Stage, filters: Filters) => void;
  setDisplay: (key: keyof Display, value: string) => void;
  setPreset: (index: number, value: Preset) => void;
  choosePreset: (stage: Stage, index: number) => void;
  chooseAllPresets: (index: number) => void;
};

export const useArenaStore = create<ArenaState>()(
  persist(
    (set) => ({
      filters: { new: emptyFilters(), finalizing: emptyFilters(), migrated: emptyFilters() },
      display: defaultDisplay,
      presets: [preset(), preset(), preset()],
      activePreset: { new: 0, finalizing: 0, migrated: 0 },
      setFilters: (stage, filters) => set((s) => ({ filters: { ...s.filters, [stage]: filters } })),
      setDisplay: (key, value) => set((s) => ({ display: { ...s.display, [key]: value } })),
      setPreset: (i, value) => set((s) => ({ presets: s.presets.map((p, n) => (n === i ? value : p)) })),
      choosePreset: (stage, i) => set((s) => ({ activePreset: { ...s.activePreset, [stage]: i } })),
      chooseAllPresets: (i) => set({ activePreset: { new: i, finalizing: i, migrated: i } }),
    }),
    {
      name: "sentinel-arena",
      version: 1,
      // older saved presets had a different shape: reset only those
      migrate: (saved) => ({ ...(saved as ArenaState), presets: [preset(), preset(), preset()] }),
    },
  ),
);