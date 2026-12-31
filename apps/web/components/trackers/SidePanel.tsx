"use client";

import { ReactNode, useEffect, useState } from "react";
import { X } from "lucide-react";
import { field, pill } from "@/components/arena/Modal";
import { PLATFORM_FEE_PERCENT, useArenaStore } from "@/store/arenaStore";
import { useTrackerStore } from "@/store/trackerStore";
import { chainOf, walletKey } from "./data";
import { useLiveStore } from "./live";
import { ago, ChainIcon, Empty, formatAmount, useNow } from "./shared";
import { PostList } from "./SocialSide";

export type Panel = "x" | "j7" | "wallet" | "trade";

const TITLES: Record<Panel, string> = {
  x: "X Social Tracker", j7: "J7 Tweet Tracker", wallet: "Wallet Tracker", trade: "Trading",
};

export default function SidePanel({ panel, onClose }: { panel: Panel; onClose: () => void }) {
  useEffect(() => {
    // A popup opened from the panel handles Escape first.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector('[role="dialog"]')) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <aside aria-label={TITLES[panel]} className="fixed inset-y-0 right-0 z-[55] flex w-full max-w-[380px] flex-col border-l border-[#2e2a1c] bg-[#0b0b0b] shadow-2xl">
      <div className="flex items-center justify-between border-b border-[#232323] px-4 py-3">
        <h2 className="text-sm font-semibold">{TITLES[panel]}</h2>
        <button onClick={onClose} aria-label="Close panel" className="rounded-md p-1 text-[#8b8b8b] hover:text-white"><X size={16} /></button>
      </div>
      {panel === "x" ? <Scroll><PostList /></Scroll> : null}
      {panel === "j7" ? <J7Panel /> : null}
      {panel === "wallet" ? <WalletPanel /> : null}
      {panel === "trade" ? <TradingPanel /> : null}
    </aside>
  );
}

const Scroll = ({ children }: { children: ReactNode }) => <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>;

/** Tweet feed with keyword watch, for spotting a ticker or narrative early. */
function J7Panel() {
  const keywords = useTrackerStore((s) => s.keywords);
  const setKeywords = useTrackerStore((s) => s.setKeywords);
  const [only, setOnly] = useState(false);
  const words = keywords.split(",").map((w) => w.trim().toLowerCase()).filter(Boolean);

  return (
    <>
      <div className="space-y-2 border-b border-[#232323] px-4 py-3">
        <input value={keywords} onChange={(e) => setKeywords(e.target.value)} placeholder="Watch words, e.g. $QARA, cats"
          aria-label="Watch words" className={field} />
        <label className="flex items-center justify-between text-[11px] text-[#9a9a9a]">Show only matches
          <input type="checkbox" checked={only} onChange={(e) => setOnly(e.target.checked)} className="accent-[#D4AF37]" />
        </label>
      </div>
      <Scroll><PostList types={["tweet", "quote", "repost"]} keywords={words} onlyMatches={only} /></Scroll>
    </>
  );
}

function WalletPanel() {
  const wallets = useTrackerStore((s) => s.wallets);
  const all = useLiveStore((s) => s.trades);
  const now = useNow();
  const byKey = new Map(wallets.map((w) => [walletKey(w.chain, w.address), w]));
  const trades = (all ?? []).filter((t) => byKey.has(walletKey(t.chain, t.wallet)));

  return (
    <Scroll>
      <p className="border-b border-[#232323] px-4 py-2 text-[11px] text-[#777]">{wallets.length} wallets tracked. Latest trades:</p>
      {trades.map((t) => {
        const w = byKey.get(walletKey(t.chain, t.wallet))!;
        return (
          <div key={t.id} className="flex items-center gap-2 border-b border-[#181818] px-4 py-2.5 text-xs">
            <ChainIcon chain={w.chain} size={12} />
            <span className="min-w-0 truncate">{w.name}</span>
            <span className={t.side === "buy" ? "text-emerald-400" : "text-red-400"}>{t.side === "buy" ? "bought" : "sold"}</span>
            <a href={t.tx_url} target="_blank" rel="noreferrer" className="font-semibold hover:underline">{t.symbol}</a>
            <span className="ml-auto whitespace-nowrap text-[#888]">
              {t.native_amount === null ? "" : `${formatAmount(t.native_amount)} ${chainOf(w.chain).unit} · `}{ago(t.at, now)}
            </span>
          </div>
        );
      })}
      {!trades.length ? <Empty>{!wallets.length ? "Add a wallet to see its trades." : all === null ? "Loading trades…" : "No recent trades."}</Empty> : null}
    </Scroll>
  );
}

function TradingPanel() {
  const presets = useArenaStore((s) => s.presets);
  const index = useArenaStore((s) => s.activePreset.new);
  const { buySide, sellSide, buy } = presets[index];
  const [token, setToken] = useState("");

  return (
    <Scroll>
      <div className="space-y-4 p-4 text-xs">
        <label className="block text-[11px] text-[#9a9a9a]">Token address
          <input value={token} onChange={(e) => setToken(e.target.value)} className={`${field} mt-1 font-mono`} />
        </label>
        <div className="rounded-lg border border-[#232323] p-3 text-[11px] text-[#999]">
          <p className="mb-1 font-semibold text-white">Preset P{index + 1}</p>
          <p>Quick buy amount: {buy || 0}</p>
          <p>Buy: slippage {buySide.slippage || 0}%, priority {buySide.priority || 0}, bribe {buySide.bribe || 0}</p>
          <p>Sell: slippage {sellSide.slippage || 0}%, priority {sellSide.priority || 0}, bribe {sellSide.bribe || 0}</p>
          <p>Platform fee: {PLATFORM_FEE_PERCENT}%</p>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button disabled className="rounded-full bg-emerald-600 py-2 font-bold opacity-40">Buy</button>
          <button disabled className="rounded-full bg-red-600 py-2 font-bold opacity-40">Sell</button>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {[25, 50, 75, 100].map((n) => <button key={n} disabled className={`${pill(false)} opacity-40`}>{n}%</button>)}
        </div>
        <p className="text-[11px] text-[#777]">Trading is not connected yet, so these buttons are off.</p>
      </div>
    </Scroll>
  );
}
