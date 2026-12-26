export type Stage = "new" | "finalizing" | "migrated";

export const STAGES: { id: Stage; label: string }[] = [
  { id: "new", label: "New Pairs" },
  { id: "finalizing", label: "Finalizing" },
  { id: "migrated", label: "Migrated" },
];

type Raw = Record<string, unknown>;

export type ArenaToken = {
  mint: string;
  chain: string;
  symbol: string;
  name: string;
  stage: Stage;
  createdAt?: number;
  image?: string;
  protocol?: string;
  /** every field the API / realtime stream sent, flattened */
  raw: Raw;
};

const isRecord = (v: unknown): v is Raw => !!v && typeof v === "object" && !Array.isArray(v);

export function text(raw: Raw, ...keys: string[]): string | undefined {
  for (const k of keys) {
    const v = raw[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
}

export function num(raw: Raw, ...keys: string[]): number | undefined {
  for (const k of keys) {
    const v = raw[k];
    if (v === null || v === undefined || v === "" || typeof v === "boolean") continue;
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
}

export function bool(raw: Raw, ...keys: string[]): boolean | undefined {
  for (const k of keys) if (typeof raw[k] === "boolean") return raw[k] as boolean;
}

/** Numeric metrics: id -> accepted API field names. Add backend aliases here. */
export const FIELDS: Record<string, string[]> = {
  marketCap: ["market_cap_usd", "market_cap", "fdv_usd"],
  liquidity: ["liquidity_usd", "liquidity"],
  volume: ["volume_24h_usd", "volume_1h_usd", "volume_usd", "volume"],
  volume5m: ["volume_5m_usd"],
  bondingCurve: ["bonding_progress", "bonding_curve_percent"],
  fees: ["global_fees_paid", "fees_paid_sol"],
  netBuy: ["net_buy_usd"],
  txns: ["transaction_count_5m", "txns_24h", "txns"],
  buys: ["buys_24h", "buys"],
  sells: ["sells_24h", "sells"],
  viewers: ["active_viewers"],
  hiddenBy: ["hidden_by"],
  imageReuse: ["image_reuse_count"],
  holders: ["holders", "holder_count"],
  top10: ["top10_percent"],
  devHolding: ["dev_holding_percent", "dev_percent"],
  snipers: ["sniper_percent"],
  bundlers: ["bundle_percent", "bundler_percent"],
  insiders: ["insider_percent"],
  devMigrations: ["dev_migrated_count"],
  callouts: ["callout_count"],
  xReuses: ["x_reuse_count"],
  xRenames: ["x_rename_count"],
  followers: ["twitter_followers"],
  following: ["twitter_following"],
};

export function metric(t: ArenaToken, id: string): number | undefined {
  if (id === "age") return t.createdAt ? (Date.now() - t.createdAt) / 60000 : undefined;
  return num(t.raw, ...(FIELDS[id] ?? [id]));
}

/**
 * Column placement. The backend must say a token is finalizing or migrated
 * (stage / migrated / bonding_progress). Without that it stays in New Pairs.
 */
function stageOf(raw: Raw): Stage {
  const stage = text(raw, "stage", "lifecycle_stage")?.toLowerCase();
  const progress = num(raw, "bonding_progress", "bonding_curve_percent");
  if (raw.migrated === true || stage === "migrated" || (progress ?? 0) >= 100) return "migrated";
  if (stage === "finalizing" || stage === "final_stretch" || (progress ?? 0) >= 70) return "finalizing";
  return "new";
}

export function toToken(input: unknown, fallbackChain: string): ArenaToken | null {
  if (!isRecord(input)) return null;
  const raw: Raw = { ...input };
  for (const key of ["token", "meta", "market", "metrics", "socials"]) {
    if (isRecord(input[key])) Object.assign(raw, input[key]);
  }
  const mint = text(raw, "mint", "token_address", "address", "entity_id");
  if (!mint) return null;
  // Age uses the creation time when sent, otherwise when first observed.
  const created = Date.parse(text(raw, "created_at", "launched_at", "observed_at", "processed_at") ?? "");
  return {
    mint,
    chain: (text(raw, "chain") ?? fallbackChain).toLowerCase(),
    symbol: text(raw, "symbol") ?? mint.slice(0, 4),
    name: text(raw, "name") ?? "Unknown token",
    stage: stageOf(raw),
    createdAt: Number.isFinite(created) ? created : undefined,
    image: text(raw, "logo_uri", "image_uri", "image_url", "image"),
    protocol: text(raw, "launchpad_name", "protocol"),
    raw,
  };
}
