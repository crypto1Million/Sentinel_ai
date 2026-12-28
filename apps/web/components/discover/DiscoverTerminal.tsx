"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Bell,
  ChevronDown,
  Crosshair,
  Eye,
  Filter,
  ListFilter,
  PanelRight,
  Search,
  SlidersHorizontal,
  Wallet,
  X,
} from "lucide-react";

import { useChainStore, type ChainId } from "@/store/chainStore";
import {
  useRealtimeStore,
  type RealtimeEntityState,
} from "@/store/realtimeStore";

type UnknownRecord = Record<string, unknown>;

type TokenRow = {
  mint: string;
  symbol: string;
  name: string;
  chain: string;
  marketCap?: number;
  liquidity?: number;
  volume?: number;
  txns?: number;
  buys?: number;
  sells?: number;
  price?: number;
  change1m?: number;
  change5m?: number;
  change30m?: number;
  change1h?: number;
  change24h?: number;
  holders?: number;
  top10?: number;
  devHolding?: number;
  sniperHolding?: number;
  bundleHolding?: number;
  observedAt: string;
  createdAt?: string;
  imageUrl?: string;
};

type PanelKey =
  | "presets"
  | "wallets"
  | "arena"
  | "callouts"
  | "filters"
  | "token-info";

const CHAINS: { id: ChainId; short: string; title: string }[] = [
  { id: "solana", short: "SOL", title: "Solana" },
  { id: "base", short: "BASE", title: "Base" },
  { id: "ethereum", short: "ETH", title: "Ethereum" },
  { id: "bnb", short: "BNB", title: "BNB Chain" },
  { id: "robinhood", short: "HOOD", title: "Robinhood" },
  { id: "elysium", short: "HYPE", title: "Kinetiq Elysium" },
];

const TIMEFRAMES = ["1m", "5m", "30m", "1h", "24h"] as const;
type Timeframe = (typeof TIMEFRAMES)[number];

const SHORTCUTS: { key: string; label: string; panel: PanelKey; icon: typeof Wallet }[] = [
  { key: "1", label: "Presets", panel: "presets", icon: SlidersHorizontal },
  { key: "2", label: "Wallet tracker", panel: "wallets", icon: Wallet },
  { key: "3", label: "Arena tracker", panel: "arena", icon: Crosshair },
  { key: "4", label: "Callouts tracker", panel: "callouts", icon: Bell },
];

function isRecord(value: unknown): value is UnknownRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function firstValue(record: UnknownRecord, keys: string[]): unknown {
  for (const key of keys) {
    const value = record[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

function asRecord(value: unknown): UnknownRecord {
  return isRecord(value) ? value : {};
}

function readText(value: unknown, fallback = ""): string {
  if (typeof value === "string" && value.trim()) return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return fallback;
}

function readNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.replace(/[$,%\s,]/g, ""));
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function pickNumber(record: UnknownRecord, keys: string[]): number | undefined {
  return readNumber(firstValue(record, keys));
}

function compactMoney(value?: number): string {
  if (value === undefined) return "—";
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `$${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(2)}K`;
  return `$${value.toFixed(value < 1 ? 5 : 2)}`;
}

function compactNumber(value?: number): string {
  if (value === undefined) return "—";
  return new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function percent(value?: number): string {
  if (value === undefined) return "—";
  return `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function normalizeToken(input: unknown, fallbackChain: string): TokenRow | null {
  if (!isRecord(input)) return null;

  // Canonical API snapshots and realtime events have used slightly different
  // field groupings. Read known aliases without manufacturing missing metrics.
  const token = asRecord(input.token);
  const meta = asRecord(input.meta);
  const market = asRecord(input.market);
  const metrics = asRecord(input.metrics);
  const values = { ...input, ...token, ...meta, ...market, ...metrics };

  const mint = readText(firstValue(values, [
    "mint", "token_mint", "token_address", "address", "contract_address", "entity_id",
  ]));
  if (!mint) return null;

  const observedAt = readText(firstValue(values, [
    "observed_at", "observedAt", "processed_at", "created_at", "updated_at",
  ]), new Date().toISOString());

  return {
    mint,
    symbol: readText(firstValue(values, ["symbol", "ticker"]), `${mint.slice(0, 4)}…${mint.slice(-4)}`),
    name: readText(firstValue(values, ["name", "token_name"]), "Unknown token"),
    chain: readText(firstValue(values, ["chain", "network"]), fallbackChain).toLowerCase(),
    marketCap: pickNumber(values, ["market_cap_usd", "market_cap", "marketCap", "fdv", "fdv_usd"]),
    liquidity: pickNumber(values, ["liquidity_usd", "liquidity", "liquidityUsd"]),
    volume: pickNumber(values, ["volume_24h_usd", "volume_24h", "volume_usd", "volume", "volume24h"]),
    txns: pickNumber(values, ["txns_24h", "transactions_24h", "txns", "transaction_count", "transaction_count_5m"]),
    buys: pickNumber(values, ["buys_24h", "buys"]),
    sells: pickNumber(values, ["sells_24h", "sells"]),
    price: pickNumber(values, ["price_usd", "price", "priceUsd"]),
    change1m: pickNumber(values, ["price_change_1m", "change_1m", "priceChange1m"]),
    change5m: pickNumber(values, ["price_change_5m", "change_5m", "priceChange5m"]),
    change30m: pickNumber(values, ["price_change_30m", "change_30m", "priceChange30m"]),
    change1h: pickNumber(values, ["price_change_1h", "change_1h", "priceChange1h"]),
    change24h: pickNumber(values, ["price_change_24h", "change_24h", "priceChange24h"]),
    holders: pickNumber(values, ["holders", "holder_count", "num_holders"]),
    top10: pickNumber(values, ["top10_percent", "top_10_percent", "top10_holders_percent"]),
    devHolding: pickNumber(values, ["dev_holding_percent", "dev_percent", "dev_balance_percent"]),
    sniperHolding: pickNumber(values, ["sniper_percent", "snipers_percent"]),
    bundleHolding: pickNumber(values, ["bundle_percent", "bundler_percent", "bundles_percent"]),
    imageUrl: readText(firstValue(values, ["logo_uri", "image_uri", "image_url", "image"])),
    observedAt,
    createdAt: readText(firstValue(values, ["created_at", "launched_at"])),
  };
}

function fromRealtime(entity: RealtimeEntityState): TokenRow | null {
  return normalizeToken(
    { ...entity.values, mint: entity.values.mint ?? entity.entityId, chain: entity.chain },
    entity.chain || "unknown",
  );
}

function Sparkline() {
  // Neutral placeholder: the current API snapshot has no candle history.
  return (
    <svg viewBox="0 0 64 28" className="h-7 w-16 shrink-0" aria-hidden="true">
      <polyline points="0,14 64,14" fill="none" stroke="#46515C" strokeWidth="1.5" strokeDasharray="3 3" />
    </svg>
  );
}

function RiskCell({ token }: { token: TokenRow }) {
  const metrics = [
    { label: "DEV", value: token.devHolding },
    { label: "BNDL", value: token.bundleHolding },
    { label: "SNP", value: token.sniperHolding },
    { label: "TOP 10", value: token.top10 },
  ];
  return (
    <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 text-[10px] tabular-nums">
      {metrics.map((item) => {
        const risky = item.value !== undefined && item.value >= 20;
        return (
          <span key={item.label} className={risky ? "text-rose-400" : "text-emerald-400"}>
            <span className="text-[#666]">{item.label}</span>{" "}
            {item.value === undefined ? "—" : `${item.value.toFixed(1)}%`}
          </span>
        );
      })}
    </div>
  );
}

export default function DiscoverTerminal() {
  const selectedChain = useChainStore((state) => state.selectedChain);
  const setSelectedChain = useChainStore((state) => state.setSelectedChain);
  const realtimeTokens = useRealtimeStore((state) => state.tokens);
  const connection = useRealtimeStore((state) => state.connections.tokens);
  const lastEventAt = useRealtimeStore((state) => state.lastEventAt.tokens);
  const [snapshotTokens, setSnapshotTokens] = useState<TokenRow[]>([]);
  const [snapshotLoading, setSnapshotLoading] = useState(true);
  const [snapshotError, setSnapshotError] = useState("");
  const [tab, setTab] = useState<"Top" | "Trending" | "Callouts">("Trending");
  const [timeframe, setTimeframe] = useState<Timeframe>("5m");
  const [sort, setSort] = useState<"marketCap" | "volume" | "liquidity" | "observedAt">("marketCap");
  const [search, setSearch] = useState("");
  const [panel, setPanel] = useState<PanelKey | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [minLiquidity, setMinLiquidity] = useState("");
  const [hideUnknownRisk, setHideUnknownRisk] = useState(false);

  const loadSnapshot = useCallback(async (signal: AbortSignal) => {
    setSnapshotLoading(true);
    setSnapshotError("");
    try {
      const baseUrl = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
      const response = await fetch(
        `${baseUrl}/tokens/snapshot?chain=${encodeURIComponent(selectedChain)}&limit=200&offset=0`,
        { signal, cache: "no-store", headers: { Accept: "application/json" } },
      );
      if (!response.ok) throw new Error(`API returned ${response.status}`);
      const payload: unknown = await response.json();
      const data = asRecord(payload);
      const rawTokens = Array.isArray(data.tokens) ? data.tokens : [];
      setSnapshotTokens(rawTokens.map((item) => normalizeToken(item, selectedChain)).filter((item): item is TokenRow => item !== null));
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setSnapshotError(error instanceof Error ? error.message : "Unable to load token snapshot");
    } finally {
      if (!signal.aborted) setSnapshotLoading(false);
    }
  }, [selectedChain]);

  useEffect(() => {
    const controller = new AbortController();
    void loadSnapshot(controller.signal);
    return () => controller.abort();
  }, [loadSnapshot]);

  const tokens = useMemo(() => {
    const merged = new Map<string, TokenRow>();
    snapshotTokens.forEach((token) => merged.set(token.mint, token));
    Object.values(realtimeTokens).forEach((entity) => {
      const token = fromRealtime(entity);
      if (token && token.chain === selectedChain) {
        const previous = merged.get(token.mint);
        const { values } = entity;
        // Price updates carry no name or symbol, so placeholders must not replace real ones.
        if (!previous && !values.symbol && !values.name) return;
        const update = Object.fromEntries(
          Object.entries(token).filter(([, value]) => value !== undefined && value !== ""),
        );
        if (!values.symbol) delete update.symbol;
        if (!values.name) delete update.name;
        merged.set(token.mint, previous ? { ...previous, ...update } : token);
      }
    });
    return [...merged.values()].filter((token) => token.chain === selectedChain);
  }, [snapshotTokens, realtimeTokens, selectedChain]);

  const filteredTokens = useMemo(() => {
    const query = search.trim().toLowerCase();
    const minLiq = minLiquidity.trim() ? Number(minLiquidity) : undefined;
    return tokens
      .filter((token) => !query || token.symbol.toLowerCase().includes(query)
        || token.name.toLowerCase().includes(query) || token.mint.toLowerCase().includes(query))
      .filter((token) => minLiq === undefined || !Number.isFinite(minLiq) || (token.liquidity ?? 0) >= minLiq)
      .filter((token) => !hideUnknownRisk || token.top10 !== undefined || token.devHolding !== undefined)
      .sort((a, b) => {
        if (sort === "observedAt") return Date.parse(b.observedAt) - Date.parse(a.observedAt);
        return (b[sort] ?? -1) - (a[sort] ?? -1);
      });
  }, [tokens, search, minLiquidity, hideUnknownRisk, sort]);

  const walletCount = Object.keys(useRealtimeStore.getState().wallets).length;
  const activeTime = lastEventAt ? new Date(lastEventAt).toLocaleTimeString() : "Awaiting events";

  const openPanel = useCallback((next: PanelKey) => {
    setPanel((current) => current === next ? null : next);
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.ctrlKey && event.shiftKey) || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const shortcut = SHORTCUTS.find((item) => event.code === `Digit${item.key}`);
      if (shortcut) {
        event.preventDefault();
        setPanel((current) => current === shortcut.panel ? null : shortcut.panel);
      }
      if (event.key.toLowerCase() === "f") {
        event.preventDefault();
        setShowFilters((current) => !current);
      }
      if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        document.getElementById("sentinel-discover-search")?.focus();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const statusTone = connection === "live" ? "bg-emerald-400" : connection === "offline" ? "bg-rose-400" : "bg-amber-400";

  return (
    <main className="relative -m-6 flex h-[calc(100vh-110px)] xl:h-[calc(100vh-64px)] flex-col bg-[#08090B] text-[#E7E9ED]">
      {/* Discover control strip */}
      <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-[#202329] px-3 py-2 lg:px-5">
        <div className="flex items-center gap-1">
          {(["Top", "Trending", "Callouts"] as const).map((item) => (
            <button key={item} onClick={() => setTab(item)} className={`rounded-md px-3 py-2 text-xs font-semibold transition ${tab === item ? "bg-[#17251F] text-[#52D6A0]" : "text-[#8B929B] hover:bg-[#15181D] hover:text-white"}`}>
              {item}{item === "Trending" ? <ChevronDown size={12} className="ml-1 inline" /> : null}
            </button>
          ))}
          <span className="ml-2 hidden text-[11px] text-[#59616B] md:inline">/</span>
          <span className="ml-2 hidden text-[11px] text-[#727A85] md:inline">{tab === "Top" ? "Highest activity" : tab === "Callouts" ? "Community signals" : "Trending by volume"}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="mr-2 flex items-center gap-1 rounded-lg border border-[#272C33] bg-[#0E1115] p-1">
            {CHAINS.map((chain) => (
              <button key={chain.id} title={chain.title} onClick={() => setSelectedChain(chain.id)} className={`rounded-md px-2.5 py-1.5 text-[10px] font-bold tracking-wide ${selectedChain === chain.id ? "bg-[#1B2B25] text-[#5BDBA6]" : "text-[#7D8792] hover:text-white"}`}>
                {chain.short}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-0.5 rounded-md border border-[#252A31] bg-[#0E1115] p-0.5">
            {TIMEFRAMES.map((item) => (
              <button key={item} onClick={() => setTimeframe(item)} className={`rounded px-2 py-1.5 text-[10px] font-semibold ${timeframe === item ? "text-[#58D9A5]" : "text-[#8A929D] hover:text-white"}`}>{item}</button>
            ))}
          </div>
          <button title="Toggle filters (Ctrl+Shift+F)" onClick={() => setShowFilters((value) => !value)} className={`rounded-md border p-2 ${showFilters ? "border-[#3B9C76] text-[#5BDBA6]" : "border-[#252A31] text-[#89919B] hover:text-white"}`}><Filter size={14} /></button>
          <button title="Token information panel" onClick={() => openPanel("token-info")} className="rounded-md border border-[#252A31] p-2 text-[#89919B] hover:text-white"><PanelRight size={14} /></button>
        </div>
      </div>

      {/* Snapshot status + search */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1B1F25] bg-[#0A0C0F] px-3 py-2 lg:px-5">
        <div className="flex items-center gap-2 text-[10px] text-[#7C858F]">
          <span className={`h-1.5 w-1.5 rounded-full ${statusTone}`} />
          <span className="uppercase tracking-[0.12em]">{connection}</span>
          <span className="text-[#414852]">•</span>
          <span>{activeTime}</span>
          <span className="text-[#414852]">•</span>
          <span>{tokens.length} indexed tokens</span>
          {snapshotLoading ? <span className="text-amber-300">Syncing snapshot…</span> : null}
        </div>
        <label className="flex h-8 w-full max-w-[310px] items-center gap-2 rounded-md border border-[#252B32] bg-[#101419] px-2.5 text-[#727C87] focus-within:border-[#4C9B7A]">
          <Search size={13} />
          <input id="sentinel-discover-search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search token or contract  ·  Ctrl+Shift+K" className="min-w-0 flex-1 bg-transparent text-xs text-white outline-none placeholder:text-[#5B626B]" />
          {search ? <button onClick={() => setSearch("")} aria-label="Clear search"><X size={13} /></button> : null}
        </label>
      </div>

      {showFilters ? (
        <div className="flex flex-wrap items-center gap-4 border-b border-[#252A31] bg-[#101419] px-4 py-3">
          <label className="flex items-center gap-2 text-[11px] text-[#A8AFB8]">
            Min liquidity ($)
            <input value={minLiquidity} onChange={(event) => setMinLiquidity(event.target.value)} inputMode="decimal" placeholder="e.g. 10000" className="w-28 rounded border border-[#303740] bg-[#090C10] px-2 py-1.5 text-xs text-white outline-none focus:border-emerald-500" />
          </label>
          <label className="flex items-center gap-2 text-[11px] text-[#A8AFB8]">
            <input type="checkbox" checked={hideUnknownRisk} onChange={(event) => setHideUnknownRisk(event.target.checked)} className="accent-emerald-500" />
            Only tokens with risk data
          </label>
          <button onClick={() => { setMinLiquidity(""); setHideUnknownRisk(false); }} className="text-[11px] text-[#5BD6A1] hover:text-white">Reset filters</button>
        </div>
      ) : null}

      {/* Dense market table */}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full min-w-[1080px] border-collapse text-left">
          <thead className="sticky top-0 z-10 bg-[#0D1014] text-[10px] font-semibold uppercase tracking-[0.08em] text-[#707985]">
            <tr className="border-b border-[#252A31]">
              <th className="w-[310px] px-4 py-3 font-medium">Pair info</th>
              <th className="w-[112px] px-3 py-3 text-right font-medium">
                <button onClick={() => setSort("marketCap")} className={sort === "marketCap" ? "text-[#58D9A5]" : "hover:text-white"}>Market cap ↕</button>
              </th>
              <th className="w-[105px] px-3 py-3 text-right font-medium"><button onClick={() => setSort("liquidity")} className={sort === "liquidity" ? "text-[#58D9A5]" : "hover:text-white"}>Liquidity ↕</button></th>
              <th className="w-[110px] px-3 py-3 text-right font-medium"><button onClick={() => setSort("volume")} className={sort === "volume" ? "text-[#58D9A5]" : "hover:text-white"}>Volume ↕</button></th>
              <th className="w-[92px] px-3 py-3 text-center font-medium">TXNS</th>
              <th className="w-[225px] px-3 py-3 font-medium">Token info</th>
              <th className="w-[112px] px-4 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {filteredTokens.map((token) => {
              const change = timeframe === "1m" ? token.change1m
                : timeframe === "5m" ? token.change5m
                  : timeframe === "30m" ? token.change30m
                    : timeframe === "1h" ? token.change1h : token.change24h;
              const positive = change === undefined ? undefined : change >= 0;
              return (
                <tr key={`${token.chain}:${token.mint}`} className="group border-b border-[#1D2228] transition-colors hover:bg-[#11171A]">
                  <td className="px-4 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#303941] bg-[#171D22] text-xs font-bold text-[#8FE0BD]">
                        {token.imageUrl ? <img src={token.imageUrl} alt="" className="h-full w-full object-cover" /> : token.symbol.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <Link href={`/token/${encodeURIComponent(token.mint)}?chain=${encodeURIComponent(token.chain)}`} className="block truncate text-[12px] font-semibold text-[#E5E9EC] hover:text-[#63DCAA]">
                          {token.symbol} <span className="font-normal text-[#89929C]">{token.name !== "Unknown token" ? token.name : ""}</span>
                        </Link>
                        <div className="mt-1 flex items-center gap-2 text-[10px] text-[#6E7883]">
                          <span>{token.chain.toUpperCase()}</span>
                          <span>·</span>
                          <span>{timeSince(token.createdAt ?? "")}</span>
                          <button onClick={() => navigator.clipboard?.writeText(token.mint)} title="Copy contract address" className="font-mono hover:text-white">{shortAddress(token.mint)}</button>
                        </div>
                      </div>
                      <Sparkline />
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-right">
                    <div className="text-[12px] font-semibold tabular-nums text-white">{compactMoney(token.marketCap)}</div>
                    <div className={`mt-1 text-[10px] tabular-nums ${positive === undefined ? "text-[#747D87]" : positive ? "text-emerald-400" : "text-rose-400"}`}>{percent(change)}</div>
                  </td>
                  <td className="px-3 py-2.5 text-right text-[12px] font-semibold tabular-nums text-[#D7DCE0]">{compactMoney(token.liquidity)}</td>
                  <td className="px-3 py-2.5 text-right text-[12px] font-semibold tabular-nums text-[#D7DCE0]">{compactMoney(token.volume)}</td>
                  <td className="px-3 py-2.5 text-center">
                    <div className="text-[12px] font-semibold tabular-nums text-white">{compactNumber(token.txns)}</div>
                    <div className="mt-1 text-[10px] tabular-nums"><span className="text-emerald-400">{compactNumber(token.buys)}</span><span className="text-[#555D66]"> / </span><span className="text-rose-400">{compactNumber(token.sells)}</span></div>
                  </td>
                  <td className="px-3 py-2.5"><RiskCell token={token} /></td>
                  <td className="px-4 py-2.5 text-right">
                    <Link href={`/token/${encodeURIComponent(token.mint)}?chain=${encodeURIComponent(token.chain)}`} className="inline-flex h-8 items-center justify-center rounded-full border border-[#3B9D78] bg-[#42C58F] px-4 text-[10px] font-bold text-[#062217] transition hover:bg-[#62D9A8]">Open token</Link>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {!filteredTokens.length ? (
          <div className="flex min-h-[330px] flex-col items-center justify-center px-6 text-center">
            <div className="mb-3 rounded-xl border border-[#293139] bg-[#11171B] p-3 text-[#63DCAA]"><Activity size={22} /></div>
            <h2 className="text-sm font-semibold text-white">{snapshotError ? "Unable to load market snapshot" : snapshotLoading ? "Loading market snapshot" : search ? "No matching tokens" : "No tokens indexed yet"}</h2>
            <p className="mt-2 max-w-md text-xs leading-6 text-[#7E8791]">
              {snapshotError ? `The API request failed: ${snapshotError}. Confirm the API is running and NEXT_PUBLIC_API_URL is correct.` : snapshotLoading ? "Sentinel is requesting the current canonical token snapshot." : search ? "Try another symbol or contract address." : "This table is populated from /tokens/snapshot and realtime token events. No sample tokens are inserted into the feed."}
            </p>
            <button onClick={() => window.location.reload()} className="mt-4 rounded-md border border-[#34413C] px-3 py-2 text-[11px] text-[#63DCAA] hover:bg-[#15221C]">Reload snapshot</button>
          </div>
        ) : null}
      </div>

      {/* Bottom terminal bar / side-panel shortcuts */}
      <footer className="relative z-20 flex min-h-[46px] flex-wrap items-center justify-between gap-2 border-t border-[#282E35] bg-[#0B0E12]/95 px-3 py-1.5 backdrop-blur lg:px-5">
        <div className="flex flex-wrap items-center gap-1">
          {SHORTCUTS.map(({ key, label, panel: panelKey, icon: Icon }) => (
            <button key={panelKey} onClick={() => openPanel(panelKey)} title={`${label} · Ctrl+Shift+${key}`} className={`flex items-center gap-1.5 rounded-md px-2.5 py-2 text-[10px] font-medium transition ${panel === panelKey ? "bg-[#183127] text-[#65DCAA]" : "text-[#8B949E] hover:bg-[#171D22] hover:text-white"}`}>
              <Icon size={13} /> {label} <kbd className="ml-1 rounded border border-[#333B43] px-1 py-0.5 text-[9px] text-[#77818B]">⌃⇧{key}</kbd>
            </button>
          ))}
          <span className="mx-1 hidden h-5 w-px bg-[#30363D] md:block" />
          <button onClick={() => openPanel("filters")} title="Open filters · Ctrl+Shift+F" className="rounded-md p-2 text-[#8B949E] hover:bg-[#171D22] hover:text-white"><ListFilter size={14} /></button>
          <button onClick={() => openPanel("token-info")} title="Open token information" className="rounded-md p-2 text-[#8B949E] hover:bg-[#171D22] hover:text-white"><Eye size={14} /></button>
        </div>
        <div className="flex items-center gap-3 text-[10px] text-[#7C858F]">
          <span>{CHAINS.find((chain) => chain.id === selectedChain)?.short}</span>
          <span>{compactNumber(tokens.length)} tokens</span>
          <span className="flex items-center gap-1"><span className={`h-1.5 w-1.5 rounded-full ${statusTone}`} />{connection}</span>
        </div>
      </footer>

      {/* Slide-over panels */}
      {panel ? (
        <div className="fixed inset-0 z-[60] bg-black/50" onClick={() => setPanel(null)}>
          <aside onClick={(event) => event.stopPropagation()} className="absolute bottom-0 right-0 top-0 flex w-full max-w-[390px] flex-col border-l border-[#2B333B] bg-[#0D1116] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#252C33] px-4 py-4">
              <div>
                <p className="text-[10px] uppercase tracking-[0.15em] text-[#5BD6A1]">Sentinel workspace</p>
                <h2 className="mt-1 text-sm font-semibold text-white">{panelTitle(panel)}</h2>
              </div>
              <button onClick={() => setPanel(null)} aria-label="Close panel" className="rounded-md p-2 text-[#89939E] hover:bg-[#1B2229] hover:text-white"><X size={17} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">
              <PanelContent panel={panel} walletCount={walletCount} tokenCount={tokens.length} />
            </div>
            {panel !== "token-info" ? (
              <div className="border-t border-[#252C33] px-4 py-3 text-[10px] text-[#68737E]">
                Keyboard: Ctrl + Shift + {panel === "filters" ? "F" : SHORTCUTS.find((item) => item.panel === panel)?.key}
              </div>
            ) : null}
          </aside>
        </div>
      ) : null}
    </main>
  );
}

function shortAddress(value: string): string {
  return value.length > 13 ? `${value.slice(0, 5)}…${value.slice(-4)}` : value;
}

function timeSince(value: string): string {
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return "—";
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h`;
  return `${Math.floor(seconds / 86400)}d`;
}

function panelTitle(panel: PanelKey): string {
  const titles: Record<PanelKey, string> = {
    presets: "Trading presets",
    wallets: "Wallet tracker",
    arena: "Arena tracker",
    callouts: "Callouts tracker",
    filters: "Discovery filters",
    "token-info": "Token intelligence",
  };
  return titles[panel];
}

function PanelContent({ panel, walletCount, tokenCount }: { panel: PanelKey; walletCount: number; tokenCount: number }) {
  if (panel === "presets") {
    return (
      <div className="space-y-3">
        <p className="text-xs leading-5 text-[#89939E]">Preset controls are shown here as a workspace shell. Trade execution is intentionally not connected by this Discover UI.</p>
        {["Conservative", "Balanced", "Aggressive"].map((name, index) => (
          <div key={name} className="rounded-lg border border-[#2B333B] bg-[#121820] p-3">
            <div className="flex items-center justify-between"><span className="text-xs font-semibold text-white">{name}</span><span className="text-[10px] text-[#697681]">P{index + 1}</span></div>
            <p className="mt-1 text-[10px] text-[#7E8994]">Configure buy size, slippage and priority fee in settings.</p>
          </div>
        ))}
      </div>
    );
  }

  if (panel === "wallets") {
    return <PanelStat title="Wallet records currently in realtime state" value={walletCount.toLocaleString()} note="Wallet tracker events are not synthesized. This panel will populate when the wallet stream publishes records." />;
  }

  if (panel === "arena") {
    return <PanelStat title="Tokens available to Arena" value={tokenCount.toLocaleString()} note="Arena rankings and scoring details are not part of the Discover snapshot. Connect the Arena ranking endpoint to activate this panel." />;
  }

  if (panel === "callouts") {
    return <PanelStat title="Callout feed" value="—" note="No callout feed is currently connected to this component. Callouts will appear when the backend publishes callout events." />;
  }

  if (panel === "filters") {
    return <PanelStat title="Advanced filters" value="Open above" note="Use the filter strip above the table to set minimum liquidity and require risk metrics. More filters can be added when the corresponding indexed fields exist." />;
  }

  return (
    <div className="space-y-3">
      {["Insiders", "Bundlers", "Snipers", "Dev history", "Top holders", "Pros", "Fresh wallets"].map((item) => (
        <div key={item} className="flex items-center justify-between rounded-lg border border-[#273039] bg-[#121820] px-3 py-3">
          <span className="text-xs text-[#D4DAE0]">{item}</span>
          <span className="text-[10px] text-[#6E7984]">Awaiting indexed data</span>
        </div>
      ))}
      <p className="text-[10px] leading-5 text-[#727D88]">Only fields supplied by the API or realtime event stream are displayed as measurements. This panel does not fabricate holder or wallet analysis.</p>
    </div>
  );
}

function PanelStat({ title, value, note }: { title: string; value: string; note: string }) {
  return (
    <div className="rounded-xl border border-[#2B333B] bg-[#121820] p-4">
      <p className="text-[11px] text-[#929DA8]">{title}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums text-white">{value}</p>
      <p className="mt-3 text-[11px] leading-5 text-[#78838E]">{note}</p>
    </div>
  );
}