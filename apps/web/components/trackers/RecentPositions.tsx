"use client";

import { useState } from "react";
import { Settings, TrendingUp } from "lucide-react";
import { field, pill } from "@/components/arena/Modal";
import { useTrackerStore } from "@/store/trackerStore";
import { chainOf, CHAINS, ChainKey } from "./data";
import { useLiveStore } from "./live";
import { ChainIcon, formatAmount, IconButton, shortAddress } from "./shared";

export default function RecentPositions() {
  const view = useTrackerStore((s) => s.positionView);
  const setView = useTrackerStore((s) => s.setPositionView);
  const mine = useTrackerStore((s) => s.myWallet);
  const positions = useLiveStore((s) => s.positions);
  const offline = useLiveStore((s) => s.offline);
  const status = useLiveStore((s) => s.status);
  const error = useLiveStore((s) => s.errors.positions);
  const [open, setOpen] = useState(false);

  const rows = (positions ?? [])
    .filter((p) => !(view.hideClosed && p.closed) && !(view.hideLosers && p.pnl_percent < 0))
    .sort((a, b) => (view.sort === "pnl" ? b.pnl_percent - a.pnl_percent : b.opened_at - a.opened_at));

  const empty = !mine ? "Add your wallet in settings to see positions."
    : error ? error
    : positions === null ? "Loading your positions…"
    : mine.chain !== "solana" && status && !status.evm_history ? "Positions on this chain need ALCHEMY_API_KEY."
    : "No positions in your recent trades.";

  return (
    <div className="flex items-center gap-2 border-b border-[#232323] px-4 py-1.5 text-xs">
      <TrendingUp size={14} className="shrink-0 text-[#D4AF37]" />
      <span className="shrink-0 font-semibold">Recent Position</span>

      <div className="relative shrink-0">
        <IconButton label="Recent position settings" active={open} onClick={() => setOpen(!open)}>
          <Settings size={13} />
        </IconButton>
        {open ? (
          <>
            <button aria-label="Close settings" className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
            <div className="absolute left-0 top-8 z-40 w-72 space-y-3 rounded-xl border border-[#2e2a1c] bg-[#0d0d0d] p-3 shadow-2xl">
              <MyWallet />
              <div>
                <p className="mb-1.5 text-[11px] text-[#8b8b8b]">Sort by</p>
                <div className="flex gap-2">
                  <button className={pill(view.sort === "recent")} onClick={() => setView({ sort: "recent" })}>Most recent</button>
                  <button className={pill(view.sort === "pnl")} onClick={() => setView({ sort: "pnl" })}>Biggest PnL</button>
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-[11px] text-[#8b8b8b]">Show</p>
                <div className="flex gap-2">
                  <button className={pill(view.show === "percent")} onClick={() => setView({ show: "percent" })}>PnL %</button>
                  <button className={pill(view.show === "value")} onClick={() => setView({ show: "value" })}>Value</button>
                </div>
              </div>
              <label className="flex items-center justify-between text-[11px]">Hide closed positions
                <input type="checkbox" checked={view.hideClosed} onChange={(e) => setView({ hideClosed: e.target.checked })} className="accent-[#D4AF37]" />
              </label>
              <label className="flex items-center justify-between text-[11px]">Hide losing positions
                <input type="checkbox" checked={view.hideLosers} onChange={(e) => setView({ hideLosers: e.target.checked })} className="accent-[#D4AF37]" />
              </label>
              <p className="text-[10px] text-[#666]">PnL covers tokens bought in your latest trades, at current prices.</p>
            </div>
          </>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
        {rows.map((p) => (
          <span key={p.id} className={`flex shrink-0 items-center gap-1.5 rounded-md border border-[#232323] px-2 py-1 ${p.closed ? "opacity-50" : ""}`}>
            <ChainIcon chain={p.chain} size={12} />
            <span>{p.symbol}</span>
            <span className={p.pnl_percent >= 0 ? "text-emerald-400" : "text-red-400"}>
              {view.show === "percent"
                ? `${p.pnl_percent >= 0 ? "+" : ""}${p.pnl_percent}%`
                : `${formatAmount(p.value)} ${chainOf(p.chain).unit}`}
            </span>
          </span>
        ))}
        {!rows.length ? <span className="truncate text-[#666]">{empty}</span> : null}
      </div>

      <span className={`flex shrink-0 items-center gap-1.5 text-[10px] ${offline ? "text-rose-300" : "text-[#777]"}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${offline ? "bg-rose-500" : status ? "bg-emerald-400" : "bg-[#666]"}`} />
        {offline ? "API offline" : status ? "Live data" : "Connecting"}
      </span>
    </div>
  );
}

function MyWallet() {
  const mine = useTrackerStore((s) => s.myWallet);
  const save = useTrackerStore((s) => s.setMyWallet);
  const [chain, setChain] = useState<ChainKey>(mine?.chain ?? "solana");
  const [address, setAddress] = useState(mine?.address ?? "");
  const [error, setError] = useState("");

  if (mine) {
    return (
      <div className="flex items-center gap-2 text-[11px]">
        <ChainIcon chain={mine.chain} size={12} />
        <span className="flex-1">My wallet {shortAddress(mine.address)}</span>
        <button onClick={() => { save(null); setAddress(""); }} className="text-[#F5C84C]">Change</button>
      </div>
    );
  }
  return (
    <form className="space-y-1.5" onSubmit={(e) => {
      e.preventDefault();
      const a = address.trim();
      const valid = chain === "solana" ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a) : /^0x[0-9a-fA-F]{40}$/.test(a);
      if (!valid) return setError(`Not a ${chainOf(chain).label} address.`);
      save({ chain, address: a });
      setError("");
    }}>
      <p className="text-[11px] text-[#8b8b8b]">My wallet (public address only)</p>
      <select value={chain} onChange={(e) => setChain(e.target.value as ChainKey)} aria-label="My wallet chain" className={field}>
        {CHAINS.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
      </select>
      <div className="flex gap-2">
        <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Address" aria-label="My wallet address" className={`${field} font-mono`} />
        <button className={pill(false)}>Save</button>
      </div>
      {error ? <p role="alert" className="text-[10px] text-red-400">{error}</p> : null}
    </form>
  );
}
