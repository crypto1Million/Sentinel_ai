"use client";

import { useState } from "react";
import { Settings, TrendingUp } from "lucide-react";
import { pill } from "@/components/arena/Modal";
import { useTrackerStore } from "@/store/trackerStore";
import { chainOf, SAMPLE_POSITIONS } from "./data";
import { ChainIcon, IconButton } from "./shared";

export default function RecentPositions() {
  const view = useTrackerStore((s) => s.positionView);
  const setView = useTrackerStore((s) => s.setPositionView);
  const [open, setOpen] = useState(false);

  const rows = SAMPLE_POSITIONS
    .filter((p) => !(view.hideClosed && p.closed) && !(view.hideLosers && p.pnlPercent < 0))
    .sort((a, b) => (view.sort === "pnl" ? b.pnlPercent - a.pnlPercent : b.openedAt - a.openedAt));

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
            <div className="absolute left-0 top-8 z-40 w-60 space-y-3 rounded-xl border border-[#2e2a1c] bg-[#0d0d0d] p-3 shadow-2xl">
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
            </div>
          </>
        ) : null}
      </div>

      <div className="flex min-w-0 flex-1 gap-2 overflow-x-auto">
        {rows.map((p) => (
          <span key={p.id} className={`flex shrink-0 items-center gap-1.5 rounded-md border border-[#232323] px-2 py-1 ${p.closed ? "opacity-50" : ""}`}>
            <ChainIcon chain={p.chain} size={12} />
            <span>{p.symbol}</span>
            <span className={p.pnlPercent >= 0 ? "text-emerald-400" : "text-red-400"}>
              {view.show === "percent"
                ? `${p.pnlPercent >= 0 ? "+" : ""}${p.pnlPercent}%`
                : `${p.value} ${chainOf(p.chain).unit}`}
            </span>
          </span>
        ))}
        {!rows.length ? <span className="text-[#666]">No positions to show.</span> : null}
      </div>

      <span className="hidden shrink-0 rounded-full border border-[#3a3420] px-2 py-0.5 text-[10px] text-[#b89b3c] sm:block">
        Sample data
      </span>
    </div>
  );
}
