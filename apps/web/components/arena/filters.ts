import { ArenaToken, bool, metric, text } from "./types";

export type Range = { min?: string; max?: string };

export type Filters = {
  keywords: string;
  exclude: string;
  protocols: string[];
  quotes: string[];
  toggles: string[];
  ranges: Record<string, Range>;
  includeHandles: string;
  excludeHandles: string;
};

export const emptyFilters = (): Filters => ({
  keywords: "", exclude: "", protocols: [], quotes: [], toggles: [], ranges: {},
  includeHandles: "", excludeHandles: "",
});

export const PROTOCOLS: Record<string, string[]> = {
  solana: ["Pump.fun", "Raydium LaunchLab", "Meteora Dynamic Bonding Curve", "Meteora Launch Pool", "Jupiter Studio", "Moonshot", "BONKfun", "Heaven", "Believe", "Bags", "Boop", "DAOS.FUN"],
  base: ["Clanker", "Zora Coins", "Uniswap Liquidity Launchpad", "PinkSale"],
  ethereum: ["Zora Coins", "Uniswap Liquidity Launchpad", "PinkSale"],
  bnb: ["Four.Meme"],
  robinhood: [],
  elysium: [],
};

export const QUOTES = ["SOL", "USDC", "USD1", "USDT", "Stock", "Other"];

type Test = (t: ArenaToken) => boolean;
const flag = (...keys: string[]): Test => (t) => bool(t.raw, ...keys) === true;
const has = (t: ArenaToken, ...keys: string[]) => !!text(t.raw, ...keys);
const x = (t: ArenaToken) => text(t.raw, "twitter", "twitter_url", "x_url");
const socialCount = (t: ArenaToken) =>
  [x(t), text(t.raw, "website"), text(t.raw, "telegram"), text(t.raw, "tiktok")].filter(Boolean).length;

/** A toggle passes only when the data positively proves it. */
export const TOGGLES: Record<"audit" | "socials", [string, string, Test][]> = {
  audit: [
    ["devSold", "Dev Sell All", flag("dev_sold_all")],
    ["ogOnly", "OG Only", flag("is_og")],
    ["originalAvatar", "Original Avatar", flag("original_avatar")],
    ["originalSocials", "Original Socials", flag("original_socials")],
    ["notVamped", "Exclude Vamped", (t) => bool(t.raw, "is_vamped") === false],
    ["noHook", "No Transfer Hook", (t) => bool(t.raw, "has_transfer_hook") === false],
    ["mintOff", "Mint Auth Disabled", flag("mint_authority_disabled")],
    ["freezeOff", "Freeze Auth Disabled", flag("freeze_authority_disabled")],
    ["lpBurnt", "LP Burnt", flag("lp_burnt")],
    ["lpLocked", "Locked LP only", flag("lp_locked")],
    ["notSuspicious", "Hide Suspicious Trading", (t) => bool(t.raw, "suspicious_trading") === false],
  ],
  socials: [
    ["dexPaid", "Dex Paid", flag("dex_paid")],
    ["hideUsePaid", "Hide UsePaid", (t) => bool(t.raw, "use_paid") === false],
    ["twitter", "Twitter", (t) => !!x(t)],
    ["website", "Website", (t) => has(t, "website")],
    ["telegram", "Telegram", (t) => has(t, "telegram")],
    ["tiktok", "TikTok", (t) => has(t, "tiktok")],
    ["anySocial", "At Least One Social", (t) => socialCount(t) > 0],
    ["pumpLive", "Only Pump Live", flag("is_live")],
    ["xProfile", "X profile only", (t) => !!x(t) && !x(t)!.includes("/status/")],
    ["noX", "No X link", (t) => !x(t)],
    ["onlyX", "Only X, no other links", (t) => !!x(t) && socialCount(t) === 1],
    ["notReusedX", "Hide reused X", (t) => metric(t, "xReuses") === 0],
  ],
};

export const RANGES: Record<"metrics" | "audit" | "socials", [string, [string, string][]][]> = {
  metrics: [
    ["Valuation & Liquidity", [["liquidity", "Liquidity $"], ["marketCap", "Market Cap $"], ["bondingCurve", "B. curve %"], ["fees", "Global Fees Paid SOL"]]],
    ["Volume & Flow", [["volume", "Volume $"], ["volume5m", "5m Volume $"], ["netBuy", "Net Buy $"], ["txns", "Txns"], ["buys", "Num Buys"], ["sells", "Num Sells"]]],
    ["Activity & Timing", [["viewers", "Active Viewers"], ["hiddenBy", "Hidden By"], ["age", "Age (minutes)"]]],
  ],
  audit: [
    ["Token", [["imageReuse", "Image Reuse"]]],
    ["Calls", [["callouts", "Callouts"]]],
    ["Dev", [["devHolding", "Dev holding %"], ["devMigrations", "Dev migrations"]]],
    ["Holders", [["holders", "Holders"], ["top10", "Top 10 %"], ["snipers", "Snipers %"], ["bundlers", "Bundlers %"], ["insiders", "Insiders %"]]],
  ],
  socials: [["X account", [["xReuses", "X Reuses"], ["xRenames", "X Renames"], ["followers", "Twitter Followers"], ["following", "Twitter Following"]]]],
};

const words = (s: string) => s.toLowerCase().split(",").map((w) => w.trim()).filter(Boolean);
const bound = (s?: string) => (s && Number.isFinite(Number(s)) ? Number(s) : undefined);

export function matches(t: ArenaToken, f: Filters): boolean {
  const hay = `${t.symbol} ${t.name} ${t.mint}`.toLowerCase();
  const inc = words(f.keywords);
  if (inc.length && !inc.some((w) => hay.includes(w))) return false;
  if (words(f.exclude).some((w) => hay.includes(w))) return false;
  if (f.protocols.length && !(t.protocol && f.protocols.includes(t.protocol))) return false;
  if (f.quotes.length) {
    const q = text(t.raw, "quote_symbol", "quote_token_symbol")?.toUpperCase();
    const known = QUOTES.map((v) => v.toUpperCase());
    const key = q && known.includes(q) ? q : "OTHER";
    if (!f.quotes.map((v) => v.toUpperCase()).includes(key)) return false;
  }
  for (const [id, , test] of [...TOGGLES.audit, ...TOGGLES.socials]) {
    if (f.toggles.includes(id) && !test(t)) return false;
  }
  for (const [id, r] of Object.entries(f.ranges)) {
    const min = bound(r.min), max = bound(r.max);
    if (min === undefined && max === undefined) continue;
    const v = metric(t, id);
    if (v === undefined || (min !== undefined && v < min) || (max !== undefined && v > max)) return false;
  }
  const handle = (x(t) ?? "").split("?")[0].replace(/\/+$/, "").replace(/^https?:\/\/(www\.)?(x|twitter)\.com\//, "").split("/")[0].replace("@", "").toLowerCase();
  const inH = words(f.includeHandles.replace(/@/g, ""));
  if (inH.length && !inH.includes(handle)) return false;
  if (handle && words(f.excludeHandles.replace(/@/g, "")).includes(handle)) return false;
  return true;
}

export const activeCount = (f: Filters) =>
  f.toggles.length + (f.protocols.length ? 1 : 0) + (f.quotes.length ? 1 : 0) +
  Object.values(f.ranges).filter((r) => r.min || r.max).length +
  [f.keywords, f.exclude, f.includeHandles, f.excludeHandles].filter(Boolean).length;
