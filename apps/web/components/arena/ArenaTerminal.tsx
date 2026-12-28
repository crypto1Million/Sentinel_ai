"use client";

import { useEffect, useMemo, useState } from "react";
import { Settings, SlidersHorizontal, ListFilter, Wallet } from "lucide-react";
import { PLATFORM_FEE_PERCENT, useArenaStore } from "@/store/arenaStore";
import { useChainStore, type ChainId } from "@/store/chainStore";
import { useRealtimeStore } from "@/store/realtimeStore";
import FilterModal from "./FilterModal";
import { activeCount, matches } from "./filters";
import { DisplayModal, PresetModal } from "./SettingsModals";
import TokenCard from "./TokenCard";
import { ArenaToken, Stage, STAGES, toToken } from "./types";

const CHAINS: [ChainId, string, string][] = [
  ["solana", "Solana", "solana"], ["elysium", "Elysium", "elysium"], ["bnb", "BNB", "bnb"],
  ["base", "Base", "base"], ["ethereum", "Ethereum", "ethereum"], ["robinhood", "Robinhood", "robinhood-chain"],
];

export default function ArenaTerminal() {
  const { selectedChain, setSelectedChain } = useChainStore();
  const live = useRealtimeStore((s) => s.tokens);
  const connection = useRealtimeStore((s) => s.connections.tokens);
  const { filters, display, presets, activePreset, choosePreset, chooseAllPresets } = useArenaStore();
  const [snapshot, setSnapshot] = useState<ArenaToken[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [queries, setQueries] = useState<Record<Stage, string>>({ new: "", finalizing: "", migrated: "" });
  const [filterStage, setFilterStage] = useState<Stage | null>(null);
  const [presetIndex, setPresetIndex] = useState<number | null>(null);
  const [showDisplay, setShowDisplay] = useState(false);
  const [, setTick] = useState(0);

  // keeps token ages current
  useEffect(() => {
    const id = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const base = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
    setSnapshot([]);
    setError("");
    setLoading(true);
    fetch(`${base}/tokens/snapshot?chain=${selectedChain}&limit=200`, { signal: controller.signal, cache: "no-store" })
      .then((r) => { if (!r.ok) throw new Error(`API returned ${r.status}`); return r.json(); })
      .then((data) => setSnapshot((Array.isArray(data.tokens) ? data.tokens : []).map((i: unknown) => toToken(i, selectedChain)).filter(Boolean) as ArenaToken[]))
      .catch((e) => { if (e.name !== "AbortError") setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [selectedChain]);

  const tokens = useMemo(() => {
    const byMint = new Map(snapshot.map((t) => [t.mint, t]));
    Object.values(live).forEach((e) => {
      if (e.chain !== selectedChain) return;
      const mint = String(e.values.mint ?? e.entityId);
      const update = Object.fromEntries(Object.entries(e.values).filter(([, v]) => v !== null && v !== undefined && v !== ""));
      // A price update alone has no name or symbol, so it cannot start a new card.
      if (!byMint.has(mint) && !update.symbol && !update.name) return;
      const next = toToken({ ...byMint.get(mint)?.raw, ...update, mint, chain: e.chain }, selectedChain);
      if (next) byMint.set(mint, next);
    });
    return [...byMint.values()].filter((t) => t.chain === selectedChain).sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  }, [snapshot, live, selectedChain]);

  return (
    <div className="-m-6 flex h-[calc(100vh-112px)] flex-col bg-[#070707] xl:h-[calc(100vh-64px)]">
      <div className="flex flex-wrap items-center gap-4 border-b border-[#232323] px-4 py-3">
        <h1 className="text-xl font-semibold">Arena</h1>
        <div className="flex gap-1 rounded-full border border-[#292929] bg-[#0f0f0f] p-1">
          {CHAINS.map(([id, label, file]) => (
            <button key={id} title={label} aria-label={label} onClick={() => setSelectedChain(id)} className={`rounded-full border p-1.5 ${selectedChain === id ? "border-[#D4AF37] bg-[#D4AF37]/10" : "border-transparent opacity-60 hover:opacity-100"}`}>
              <img src={`/brand/chains/${file}.svg`} alt="" className="h-4 w-4 object-contain" />
            </button>
          ))}
        </div>
        <span className="text-[10px] uppercase tracking-widest text-[#777]">{connection}</span>
        <div className="ml-auto flex items-center gap-2 text-xs">
          <button onClick={() => setShowDisplay(true)} className="flex items-center gap-1.5 rounded-lg border border-[#292929] px-3 py-1.5 text-[#bbb] hover:text-white"><SlidersHorizontal size={13} /> Display</button>
          <button onClick={() => setPresetIndex(activePreset.new)} aria-label="Fee settings" className="rounded-lg border border-[#292929] p-2 text-[#bbb] hover:text-white"><Settings size={13} /></button>
          <span title="Connect balance data to show your wallet" className="flex items-center gap-1.5 rounded-lg border border-[#292929] px-3 py-1.5"><Wallet size={13} className="text-[#D4AF37]" /> —</span>
        </div>
      </div>

      {error ? <p className="border-b border-[#3a1d1d] bg-[#170d0d] px-4 py-1.5 text-[11px] text-rose-300">Snapshot failed: {error}. Check the API and NEXT_PUBLIC_API_URL.</p> : null}

      <div className={`grid min-h-0 flex-1 grid-flow-col auto-cols-[minmax(360px,1fr)] overflow-x-auto ${display.tables === "Spaced" ? "gap-3 p-3" : ""}`}>
        {STAGES.map(({ id, label }) => {
          const query = queries[id].trim().toLowerCase();
          const rows = tokens.filter((t) => t.stage === id && matches(t, filters[id]) && (!query || `${t.symbol} ${t.name} ${t.mint}`.toLowerCase().includes(query)));
          const count = activeCount(filters[id]);
          return (
            <section key={id} aria-label={label} className={`flex min-h-0 flex-col border-[#232323] ${display.tables === "Spaced" ? "rounded-xl border" : "border-r"}`}>
              <header className="flex items-center gap-2 border-b border-[#232323] px-3 py-2">
                <h2 className="whitespace-nowrap text-sm font-semibold">{label}</h2>
                {display.searchBar === "Show" ? <input aria-label={`Search ${label}`} value={queries[id]} onChange={(e) => setQueries({ ...queries, [id]: e.target.value })} placeholder="Search ticker or name" className="min-w-0 flex-1 rounded-full border border-[#262626] bg-[#0d0d0d] px-3 py-1 text-[11px] outline-none focus:border-[#D4AF37]" /> : null}
                <div className="ml-auto flex items-center gap-1 text-[10px]">
                  {presets.map((_, i) => (
                    <button key={i} onClick={() => (activePreset[id] === i ? setPresetIndex(i) : choosePreset(id, i))} title="Click again to edit fees" className={activePreset[id] === i ? "font-bold text-[#F5C84C]" : "text-[#777]"}>P{i + 1}</button>
                  ))}
                  <button aria-label={`${label} filters`} onClick={() => setFilterStage(id)} className={`ml-1 flex items-center ${count ? "text-[#F5C84C]" : "text-[#888]"}`}><ListFilter size={14} />{count || ""}</button>
                </div>
              </header>
              <div className="min-h-0 flex-1 overflow-y-auto">
                {rows.map((t) => <TokenCard key={t.mint} token={t} buy={presets[activePreset[id]].buy} />)}
                {!rows.length ? <p className="p-8 text-center text-xs text-[#666]">{loading ? "Loading…" : count || query ? "No tokens match your filters." : "No tokens yet."}</p> : null}
              </div>
            </section>
          );
        })}
      </div>

      <footer className="flex flex-wrap items-center gap-3 border-t border-[#232323] bg-[#0b0b0b] px-4 py-2 text-[11px]">
        <span className="text-[#8b8b8b]">Presets</span>
        {presets.map((_, i) => {
          const on = STAGES.every((s) => activePreset[s.id] === i);
          return <button key={i} onClick={() => chooseAllPresets(i)} aria-pressed={on} className={`rounded-md border px-2.5 py-1 font-bold ${on ? "border-[#D4AF37] bg-[#D4AF37]/10 text-[#F5C84C]" : "border-[#292929] text-[#777]"}`}>P{i + 1}</button>;
        })}
        <button onClick={() => setPresetIndex(activePreset.new)} className="flex items-center gap-2 rounded-md border border-[#292929] px-2.5 py-1 text-[#bbb] hover:text-white">
          <Settings size={12} />
          Buy: slippage {presets[activePreset.new].buySide.slippage || 0}% · priority {presets[activePreset.new].buySide.priority || 0} · bribe {presets[activePreset.new].buySide.bribe || 0} · platform {PLATFORM_FEE_PERCENT}%
        </button>
      </footer>

      {filterStage ? <FilterModal initialStage={filterStage} chain={selectedChain} onClose={() => setFilterStage(null)} /> : null}
      {showDisplay ? <DisplayModal onClose={() => setShowDisplay(false)} /> : null}
      {presetIndex !== null ? <PresetModal initial={presetIndex} chain={selectedChain} onClose={() => setPresetIndex(null)} /> : null}
    </div>
  );
}