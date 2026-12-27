"use client";

import { useState } from "react";
import { DISPLAY_OPTIONS, Display, FeeSide, PLATFORM_FEE_PERCENT, useArenaStore } from "@/store/arenaStore";
import Modal, { field, pill } from "./Modal";

const LABELS: Record<keyof Display, string> = {
  metricsSize: "Metrics Size", socialsSize: "Socials Size", tables: "Spaced Tables",
  searchBar: "Show Search Bar", imageShape: "Image Shape", progress: "Progress Bar",
  volume: "Volume Placement", marketCap: "Round Market Caps", bondingHover: "Bonding % on Hover",
};

export function DisplayModal({ onClose }: { onClose: () => void }) {
  const { display, setDisplay } = useArenaStore();
  return (
    <Modal title="Arena Display" onClose={onClose}>
      {(Object.keys(DISPLAY_OPTIONS) as (keyof Display)[]).map((key) => (
        <div key={key} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d1d1d] py-3">
          <span className="text-xs text-[#cfcfcf]">{LABELS[key]}</span>
          <div className="flex gap-2">
            {DISPLAY_OPTIONS[key].map((v) => <button key={v} onClick={() => setDisplay(key, v)} className={pill(display[key] === v)}>{v}</button>)}
          </div>
        </div>
      ))}
    </Modal>
  );
}
  
const SYMBOL: Record<string, string> = { solana: "SOL", base: "ETH", ethereum: "ETH", bnb: "BNB", robinhood: "ETH" };

const decimal = (v: string, max?: number) => {
  if (!/^\d*\.?\d*$/.test(v)) return null;
  return max !== undefined && Number(v) > max ? String(max) : v;
};

export function PresetModal({ initial, chain, onClose }: { initial: number; chain: string; onClose: () => void }) {
  const [index, setIndex] = useState(initial);
  const [side, setSide] = useState<"buySide" | "sellSide">("buySide");
  const presets = useArenaStore((s) => s.presets);
  const setPreset = useArenaStore((s) => s.setPreset);
  const chooseAll = useArenaStore((s) => s.chooseAllPresets);
  const preset = presets[index];
  const fees = preset[side];
  const unit = SYMBOL[chain] ?? "native";
  const amount = Number(preset.buy) || 0;
  const platform = (amount * PLATFORM_FEE_PERCENT) / 100;
  const network = (Number(fees.priority) || 0) + (Number(fees.bribe) || 0);
  const num = (v: number) => Number(v.toFixed(6)).toString();

  const edit = (key: keyof FeeSide, value: string) => {
    const next = decimal(value, key === "slippage" ? 100 : undefined);
    if (next !== null) setPreset(index, { ...preset, [side]: { ...fees, [key]: next } });
  };

  const rows: [keyof FeeSide, string, string][] = [
    ["slippage", "Slippage", "%"],
    ["priority", "Priority fee (MEV)", unit],
    ["bribe", "Bribe fee (validator)", unit],
  ];

  return (
    <Modal title="Trading Settings" onClose={onClose} footer={
      <button onClick={() => { chooseAll(index); onClose(); }} className="w-full rounded-full bg-[#F5C84C] py-2 text-xs font-bold text-black">Done</button>
    }>
      <div className="mb-3 grid grid-cols-3 gap-2">
        {presets.map((_, i) => <button key={i} onClick={() => setIndex(i)} className={pill(index === i)}>PRESET {i + 1}</button>)}
      </div>
      <div className="mb-4 grid grid-cols-2 gap-2">
        <button onClick={() => setSide("buySide")} className={pill(side === "buySide")}>Buy settings</button>
        <button onClick={() => setSide("sellSide")} className={pill(side === "sellSide")}>Sell settings</button>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {rows.map(([key, label, suffix]) => (
          <label key={key} className="text-[11px] text-[#9a9a9a]">{label} ({suffix})
            <input inputMode="decimal" value={fees[key]} onChange={(e) => edit(key, e.target.value)} className={field} />
          </label>
        ))}
      </div>
      <div className="mt-4 flex justify-between rounded-lg border border-[#2e2a1c] px-3 py-2 text-xs">
        <span className="text-[#cfcfcf]">Sentinel platform fee</span>
        <span className="font-semibold text-[#F5C84C]">{PLATFORM_FEE_PERCENT}% per trade</span>
      </div>
      {side === "buySide" ? (
        <>
          <label className="mt-4 block text-[11px] text-[#9a9a9a]">Quick buy amount ({unit})
            <input inputMode="decimal" value={preset.buy} onChange={(e) => { const v = decimal(e.target.value); if (v !== null) setPreset(index, { ...preset, buy: v }); }} className={field} />
          </label>
          <dl className="mt-3 space-y-1 text-[11px] text-[#9a9a9a]">
            <div className="flex justify-between"><dt>Platform fee</dt><dd>{num(platform)} {unit}</dd></div>
            <div className="flex justify-between"><dt>Priority + bribe</dt><dd>{num(network)} {unit}</dd></div>
            <div className="flex justify-between font-semibold text-white"><dt>Total fees on this buy</dt><dd>{num(platform + network)} {unit}</dd></div>
          </dl>
        </>
      ) : (
        <p className="mt-3 text-[11px] text-[#9a9a9a]">On each sell: {PLATFORM_FEE_PERCENT}% of the sale value, plus {num(network)} {unit} in priority and bribe.</p>
      )}
      <p className="mt-3 text-[10px] text-[#666]">Saved in this browser. Trade execution is not connected yet.</p>
    </Modal>
  );
}