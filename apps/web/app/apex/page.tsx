"use client";

import { useMemo } from "react";
import ChainTabs from "@/components/ChainTabs/ChainTabs";
import { useChainStore } from "@/store/chainStore";
import { useRealtimeStore } from "@/store/realtimeStore";

function numberValue(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

export default function ApexPage() {
  const chain = useChainStore((state) => state.selectedChain);
  const walletRecords = useRealtimeStore((state) => state.wallets);
  const connection = useRealtimeStore((state) => state.connections.wallets);

  const leaders = useMemo(() => Object.values(walletRecords)
    .filter((entity) => (entity.chain || "unknown").toLowerCase() === chain)
    .map((entity) => ({
      address: entity.entityId,
      pnl: numberValue(entity.values.realized_pnl_usd),
      volume: numberValue(entity.values.total_volume_usd),
      winRate: numberValue(entity.values.win_rate),
      score: numberValue(entity.values.sentinel_score ?? entity.values.wallet_score),
    }))
    .filter((wallet) => wallet.pnl !== undefined)
    .sort((a, b) => (b.pnl ?? 0) - (a.pnl ?? 0)), [walletRecords, chain]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Apex</h1>
          <p className="mt-1 text-sm text-[#777]">Leaderboard derived from observed wallet performance records.</p>
        </div>
        <span className="rounded-lg border border-[#292929] bg-[#101010] px-3 py-2 text-xs text-[#999]">Wallet feed: {connection}</span>
      </div>
      <ChainTabs />
      <section className="overflow-hidden rounded-2xl border border-[#292929] bg-[#101010]">
        <div className="border-b border-[#242424] p-5">
          <h2 className="text-xl font-semibold">Observed realized-PnL leaderboard</h2>
          <p className="mt-1 text-xs text-[#777]">Only wallets with a recorded realized PnL are ranked. No fabricated trader identities or PnL figures.</p>
        </div>
        {leaders.length ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-[#666]"><tr><th className="px-5 py-3">Rank</th><th className="px-5 py-3">Wallet</th><th className="px-5 py-3">Realized PnL</th><th className="px-5 py-3">Volume</th><th className="px-5 py-3">Win rate</th><th className="px-5 py-3">Sentinel score</th></tr></thead>
              <tbody>{leaders.map((wallet, index) => (
                <tr key={wallet.address} className="border-t border-[#202020]">
                  <td className="px-5 py-4 font-bold text-[#F5C84C]">#{index + 1}</td>
                  <td className="px-5 py-4 font-mono text-xs text-white">{wallet.address}</td>
                  <td className={`px-5 py-4 font-semibold tabular-nums ${(wallet.pnl ?? 0) >= 0 ? "text-emerald-400" : "text-red-400"}`}>{wallet.pnl === undefined ? "—" : `$${wallet.pnl.toLocaleString()}`}</td>
                  <td className="px-5 py-4 tabular-nums">{wallet.volume === undefined ? "—" : `$${wallet.volume.toLocaleString()}`}</td>
                  <td className="px-5 py-4 tabular-nums">{wallet.winRate === undefined ? "—" : `${(wallet.winRate <= 1 ? wallet.winRate * 100 : wallet.winRate).toFixed(1)}%`}</td>
                  <td className="px-5 py-4 tabular-nums">{wallet.score === undefined ? "—" : `${wallet.score.toFixed(0)}/100`}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : (
          <div className="px-6 py-14 text-center">
            <h3 className="text-sm font-semibold text-white">Leaderboard data is not available yet</h3>
            <p className="mx-auto mt-2 max-w-lg text-xs leading-6 text-[#777]">Apex needs verified wallet performance records, including realized PnL. The current ingestion path does not calculate trader rankings, so the page will remain empty until the wallet analytics pipeline publishes those records.</p>
          </div>
        )}
      </section>
    </div>
  );
}
