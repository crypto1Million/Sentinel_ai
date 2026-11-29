
"use client";

import { useMemo, useState } from "react";

import ChainTabs from "@/components/ChainTabs/ChainTabs";
import TokenCard from "@/components/TokenCard/TokenCard";

import { useRealtimeStore } from "@/store/realtimeStore";
import { useChainStore } from "@/store/chainStore";

import type { RealtimeEntityState } from "@/store/realtimeStore";

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

function readString(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }

  return undefined;
}

function readNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) {
      return value;
    }

    if (typeof value === "string" && value.trim()) {
      const parsed = Number(value);

      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }

  return undefined;
}

function timestampValue(value: string): number {
  const timestamp = Date.parse(value);

  return Number.isFinite(timestamp) ? timestamp : 0;
}

function belongsToChain(
  entity: RealtimeEntityState,
  selectedChain: string,
): boolean {
  const values = entity.values ?? {};

  const chain = (
    entity.chain ||
    readString(values.chain, values.network) ||
    "unknown"
  ).toLowerCase();

  return chain === selectedChain.toLowerCase();
}

// --------------------------------------------------
// TOKEN VIEW MODEL
// --------------------------------------------------

interface DiscoverToken {
  mint: string;
  symbol: string;
  name?: string;
  chain: string;
  marketCap?: number;
  holders?: number;
  price?: number;
  observedAt: string;
}

export default function DiscoverPage() {
  const [searchQuery, setSearchQuery] = useState("");

  // Zustand collections
  const tokenRecords = useRealtimeStore((state) => state.tokens);
  const scoreRecords = useRealtimeStore((state) => state.scores);
  const walletRecords = useRealtimeStore((state) => state.wallets);
  const alerts = useRealtimeStore((state) => state.alerts);

  const connectionStatus = useRealtimeStore(
    (state) => state.connections.tokens,
  );

  const lastEventAt = useRealtimeStore(
    (state) => state.lastEventAt.tokens,
  );

  const selectedChain = useChainStore(
    (state) => state.selectedChain,
  );

  // ------------------------------------------------
  // CANONICAL TOKEN STATE -> TOKEN CARD DATA
  // ------------------------------------------------

  const tokens = useMemo<DiscoverToken[]>(() => {
    return Object.entries(tokenRecords)
      .map(([, entity]) => {
        const values = entity.values ?? {};

        const mint =
          readString(
            values.token_mint,
            values.mint,
            values.token_address,
            values.address,
          ) || entity.entityId;

        const chain = (
          entity.chain ||
          readString(values.chain, values.network) ||
          "unknown"
        ).toLowerCase();

        const symbol =
          readString(values.symbol, values.ticker) ||
          mint.slice(0, 10);

        return {
          mint,
          symbol,
          name: readString(values.name),
          chain,

          marketCap: readNumber(
            values.market_cap_usd,
            values.market_cap,
            values.marketCap,
          ),

          holders: readNumber(
            values.holders,
            values.holder_count,
            values.num_holders,
          ),

          price: readNumber(
            values.price_usd,
            values.price,
            values.priceUsd,
          ),

          observedAt: entity.observedAt,
        };
      })
      .filter((token) => token.chain === selectedChain)
      .sort(
        (a, b) =>
          timestampValue(b.observedAt) -
          timestampValue(a.observedAt),
      );
  }, [tokenRecords, selectedChain]);

  // ------------------------------------------------
  // SEARCH
  // ------------------------------------------------

  const filteredTokens = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    if (!query) {
      return tokens;
    }

    return tokens.filter((token) => {
      return (
        token.symbol.toLowerCase().includes(query) ||
        token.mint.toLowerCase().includes(query) ||
        token.name?.toLowerCase().includes(query)
      );
    });
  }, [tokens, searchQuery]);

  // ------------------------------------------------
  // CHAIN-SPECIFIC INTELLIGENCE COUNTS
  // ------------------------------------------------

  const scoreCount = Object.values(scoreRecords).filter(
    (entity) => belongsToChain(entity, selectedChain),
  ).length;

  const walletCount = Object.values(walletRecords).filter(
    (entity) => belongsToChain(entity, selectedChain),
  ).length;

  const alertCount = alerts.filter(
    (alert) =>
      (alert.chain ?? "").toLowerCase() === selectedChain,
  ).length;

  const intelligence = [
    {
      label: "Tracked Tokens",
      value: tokens.length,
    },
    {
      label: "Score Records",
      value: scoreCount,
    },
    {
      label: "Tracked Wallets",
      value: walletCount,
    },
    {
      label: "Active Alerts",
      value: alertCount,
    },
  ];

  // ------------------------------------------------
  // CONNECTION DISPLAY
  // ------------------------------------------------

  const statusLabel = connectionStatus.toUpperCase();

  const statusColor =
    connectionStatus === "live"
      ? "bg-emerald-400"
      : connectionStatus === "offline"
        ? "bg-red-400"
        : "bg-[#F5C84C]";

  const lastUpdated = lastEventAt
    ? new Date(lastEventAt).toLocaleTimeString()
    : "No token updates received";

  // ------------------------------------------------
  // UI
  // ------------------------------------------------

  return (
    <div className="space-y-6">

      {/* HEADER */}

      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">

        <div>
          <h1 className="text-3xl font-bold tracking-tight text-white">
            Discover
          </h1>

          <p className="mt-1 text-sm text-[#777]">
            Cross-chain token discovery and early opportunity detection.
          </p>
        </div>

        <div className="flex items-center gap-3 rounded-xl border border-[#292929] bg-[#101010] px-4 py-3">

          <span className={`h-2.5 w-2.5 rounded-full ${statusColor}`} />

          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-white">
              {statusLabel}
            </p>

            <p className="mt-0.5 text-[10px] text-[#777]">
              {lastUpdated}
            </p>
          </div>

        </div>

      </div>

      {/* CHAIN SELECTOR */}

      <ChainTabs />

      {/* INTELLIGENCE METRICS */}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">

        {intelligence.map((item) => (
          <div
            key={item.label}
            className="rounded-xl border border-[#292929] bg-[#101010] p-5 transition-colors hover:border-[#5A4718]"
          >

            <p className="text-xs font-medium uppercase tracking-wider text-[#777]">
              {item.label}
            </p>

            <p className="mt-3 text-3xl font-bold tabular-nums text-[#F5C84C]">
              {item.value.toLocaleString()}
            </p>

          </div>
        ))}

      </div>

      {/* MAIN DISCOVERY LAYOUT */}

      <div className="grid gap-6 xl:grid-cols-[1fr_300px]">

        {/* TOKEN FEED */}

        <section className="min-w-0 rounded-2xl border border-[#292929] bg-[#101010] p-5">

          <div className="mb-5 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">

            <div>
              <h2 className="text-xl font-semibold text-white">
                Discover Feed
              </h2>

              <p className="mt-1 text-xs text-[#777]">
                Latest canonical token updates for {selectedChain}.
              </p>
            </div>

            {/* SEARCH */}

            <input
              type="search"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search symbol or token address..."
              aria-label="Search discovered tokens"
              className="w-full rounded-lg border border-[#292929] bg-[#080808] px-4 py-2.5 text-sm text-white outline-none transition placeholder:text-[#555] focus:border-[#D4AF37] sm:max-w-xs"
            />

          </div>

          {/* TOKEN COUNT */}

          <div className="mb-4 flex items-center justify-between border-b border-[#242424] pb-3">

            <span className="text-xs text-[#777]">
              {filteredTokens.length} tokens found
            </span>

            <span className="text-[10px] uppercase tracking-wider text-[#F5C84C]">
              Newest first
            </span>

          </div>

          {/* TOKEN CARDS */}

          {filteredTokens.length > 0 ? (

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">

              {filteredTokens.slice(0, 18).map((token) => (
                <TokenCard
                  key={`${token.chain}:${token.mint}`}
                  symbol={token.symbol}
                  marketCap={token.marketCap}
                  holders={token.holders}
                  chain={token.chain}
                  price={token.price}
                  mint={token.mint}
                />
              ))}

            </div>

          ) : (

            <div className="rounded-xl border border-dashed border-[#333] px-5 py-14 text-center">

              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#433716] bg-[#17130A] text-xl text-[#F5C84C]">
                ◈
              </div>

              <h3 className="mt-4 text-sm font-semibold text-white">
                {searchQuery
                  ? "No matching tokens"
                  : "Waiting for token events"}
              </h3>

              <p className="mx-auto mt-2 max-w-sm text-xs leading-6 text-[#777]">
                {searchQuery
                  ? "Try another symbol or contract address."
                  : "Token cards will appear when canonical token events arrive through the SentinelAI realtime gateway."}
              </p>

            </div>

          )}

        </section>

        {/* DISCOVERY INTELLIGENCE */}

        <aside className="rounded-2xl border border-[#292929] bg-[#101010] p-5">

          <h2 className="text-lg font-semibold text-white">
            Discovery Intelligence
          </h2>

          <p className="mt-1 text-xs text-[#777]">
            Current tracked entities on {selectedChain}.
          </p>

          <div className="mt-5 space-y-3">

            {intelligence.map(({ label, value }) => (

              <div
                key={label}
                className="flex items-center justify-between rounded-xl border border-[#222] bg-[#151515] p-4"
              >

                <span className="text-xs text-[#999]">
                  {label}
                </span>

                <span className="text-sm font-semibold tabular-nums text-white">
                  {value.toLocaleString()}
                </span>

              </div>

            ))}

          </div>

          {/* SENTINEL ENGINE */}

          <div className="mt-5 rounded-xl border border-[#433716] bg-[#17130A] p-4">

            <div className="flex items-center justify-between">

              <span className="text-xs font-semibold uppercase tracking-wider text-[#F5C84C]">
                Sentinel Engine
              </span>

              <span className="h-2 w-2 rounded-full bg-[#F5C84C]" />

            </div>

            <p className="mt-3 text-xs leading-6 text-[#B5A77A]">
              Discovery intelligence is designed to combine developer
              history, wallet behavior, market activity, narrative
              signals and security analysis.
            </p>

          </div>

        </aside>

      </div>

    </div>
  );
}