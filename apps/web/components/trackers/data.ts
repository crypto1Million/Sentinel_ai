// Types and SAMPLE DATA for the Trackers page.
// Replace the SAMPLE_* values with API data when the backend is connected.

export type ChainKey = "solana" | "base" | "ethereum" | "bnb" | "robinhood";

export const CHAINS: { id: ChainKey; label: string; unit: string; icon: string }[] = [
  { id: "solana", label: "Solana", unit: "SOL", icon: "/brand/chains/solana.svg" },
  { id: "base", label: "Base", unit: "ETH", icon: "/brand/chains/base.svg" },
  { id: "ethereum", label: "Ethereum", unit: "ETH", icon: "/brand/chains/ethereum.svg" },
  { id: "bnb", label: "BNB Chain", unit: "BNB", icon: "/brand/chains/bnb.svg" },
  { id: "robinhood", label: "Robinhood Chain", unit: "ETH", icon: "/brand/chains/robinhood-chain.svg" },
];

export const chainOf = (id: ChainKey) => CHAINS.find((c) => c.id === id) ?? CHAINS[0];

export type Wallet = {
  id: string;
  name: string;
  address: string;
  chain: ChainKey;
  addedAt: number;
  balance: number | null;
  lastActiveAt: number | null;
  buySound: string;
  sellSound: string;
};

export type Trade = {
  id: string;
  walletId: string;
  side: "buy" | "sell";
  symbol: string;
  amount: number;
  marketCap: number;
  at: number;
};

export type Caller = {
  id: string;
  name: string;
  source: "pump.fun" | "GMGN" | "Axiom" | "Manual";
  addedAt: number;
  lastActiveAt: number | null;
  sound: string;
};

export type Callout = {
  id: string;
  callerId: string;
  symbol: string;
  chain: ChainKey;
  marketCap: number;
  text: string;
  at: number;
};

export type EventType = "tweet" | "repost" | "quote" | "reply" | "like";

export const EVENTS: { id: EventType; label: string }[] = [
  { id: "tweet", label: "Tweets" },
  { id: "repost", label: "Reposts" },
  { id: "quote", label: "Quotes" },
  { id: "reply", label: "Replies" },
  { id: "like", label: "Likes" },
];

export type Category = "Big" | "Dev" | "Trader" | "Crypto";
export const CATEGORIES: Category[] = ["Big", "Dev", "Trader", "Crypto"];

export type Account = {
  id: string;
  handle: string;
  category: Category;
  events: EventType[];
  sound: string;
  highlight: boolean;
  pinned: boolean;
};

export type Post = {
  id: string;
  handle: string;
  type: EventType;
  text: string;
  quoted?: string;
  at: number;
};

export type Position = {
  id: string;
  symbol: string;
  chain: ChainKey;
  pnlPercent: number;
  value: number;
  closed: boolean;
  openedAt: number;
};

const NOW = Date.now();
const mins = (m: number) => NOW - m * 60_000;
const DAY = 1440;
const MONTH = 43_200;

const wallet = (
  id: string, name: string, address: string, chain: ChainKey,
  addedMins: number, balance: number, activeMins: number,
): Wallet => ({
  id, name, address, chain, balance,
  addedAt: mins(addedMins), lastActiveAt: mins(activeMins),
  buySound: "Default", sellSound: "Default",
});

export const SAMPLE_WALLETS: Wallet[] = [
  wallet("w1", "Marvalo", "DemoMarva1oWa11et11111111111111111111", "solana", 20, 523, 60),
  wallet("w2", "SHEEP", "0x3b00000000000000000000000000000000002d01", "robinhood", MONTH, 25, 180),
  wallet("w3", "WAR DEV", "0xde00000000000000000000000000000000000003", "ethereum", 2, 200, DAY),
  wallet("w4", "Sample Sniper", "DemoSniperWa11et222222222222222222222", "solana", 10 * MONTH, 41, 300),
  wallet("w5", "Sample KOL", "DemoKo1Wa11et3333333333333333333333333", "solana", DAY, 12, 2 * DAY),
  wallet("w6", "Base Whale", "0xba5e000000000000000000000000000000000006", "base", 3 * DAY, 88, 14),
  wallet("w7", "BNB Degen", "0xb0b0000000000000000000000000000000000007", "bnb", 6 * DAY, 310, 45),
];

const trade = (id: string, walletId: string, side: Trade["side"], symbol: string, amount: number, marketCap: number, m: number): Trade =>
  ({ id, walletId, side, symbol, amount, marketCap, at: mins(m) });

export const SAMPLE_TRADES: Trade[] = [
  trade("t1", "w6", "buy", "PIXEL", 1.2, 48_200, 1),
  trade("t2", "w1", "buy", "QARA", 6.5, 13_300, 4),
  trade("t3", "w7", "sell", "MOCHI", 14, 221_000, 12),
  trade("t4", "w1", "sell", "DUNE", 3.1, 9_800, 27),
  trade("t5", "w2", "buy", "HOODCAT", 0.4, 6_100, 55),
  trade("t6", "w4", "buy", "MOCHI", 2.0, 90_400, 130),
  trade("t7", "w3", "sell", "WAR", 9.8, 1_450_000, 600),
];

const caller = (id: string, name: string, source: Caller["source"], addedMins: number, activeMins: number): Caller =>
  ({ id, name, source, addedAt: mins(addedMins), lastActiveAt: mins(activeMins), sound: "Default" });

export const SAMPLE_CALLERS: Caller[] = [
  caller("c1", "sample_caller", "pump.fun", 45, 8),
  caller("c2", "demo_alpha", "GMGN", 2 * DAY, 35),
  caller("c3", "test_scout", "Axiom", 5 * DAY, 400),
];

export const SAMPLE_CALLOUTS: Callout[] = [
  { id: "o1", callerId: "c1", symbol: "QARA", chain: "solana", marketCap: 13_300, text: "Sample callout: watching this one early.", at: mins(8) },
  { id: "o2", callerId: "c2", symbol: "PIXEL", chain: "base", marketCap: 48_200, text: "Sample callout: volume picking up.", at: mins(35) },
  { id: "o3", callerId: "c3", symbol: "MOCHI", chain: "bnb", marketCap: 221_000, text: "Sample callout: second leg possible.", at: mins(400) },
];

const account = (id: string, handle: string, category: Category, extra: Partial<Account> = {}): Account => ({
  id, handle, category,
  events: ["tweet", "repost", "quote", "reply"],
  sound: "Default", highlight: false, pinned: false,
  ...extra,
});

export const SAMPLE_ACCOUNTS: Account[] = [
  account("a1", "sample_bigacct", "Big", { highlight: true, pinned: true }),
  account("a2", "demo_dev", "Dev"),
  account("a3", "demo_trader", "Trader"),
  account("a4", "sample_news", "Crypto"),
];

export const SAMPLE_TOP: { handle: string; category: Category; trackers: number }[] = [
  { handle: "sample_bigacct", category: "Big", trackers: 980 },
  { handle: "demo_founder", category: "Big", trackers: 815 },
  { handle: "sample_news", category: "Crypto", trackers: 640 },
  { handle: "demo_dev", category: "Dev", trackers: 512 },
  { handle: "test_whalewatch", category: "Crypto", trackers: 377 },
  { handle: "demo_trader", category: "Trader", trackers: 298 },
  { handle: "sample_builder", category: "Dev", trackers: 156 },
];

export const SAMPLE_POSTS: Post[] = [
  { id: "p1", handle: "demo_dev", type: "tweet", text: "Sample tweet: shipping the new bonding curve for $QARA tonight.", at: mins(2) },
  { id: "p2", handle: "sample_bigacct", type: "quote", text: "Sample quote: this is worth a look.", quoted: "@demo_dev: shipping the new bonding curve for $QARA tonight.", at: mins(5) },
  { id: "p3", handle: "demo_trader", type: "reply", text: "Sample reply: what is the market cap right now?", at: mins(16) },
  { id: "p4", handle: "sample_news", type: "repost", text: "Sample repost: Base volume hits a new weekly high.", at: mins(48) },
  { id: "p5", handle: "demo_dev", type: "tweet", text: "Sample tweet: liquidity for $PIXEL is locked.", at: mins(95) },
  { id: "p6", handle: "sample_bigacct", type: "tweet", text: "Sample tweet: dogs had their season. Cats next?", at: mins(240) },
];

export const SAMPLE_POSITIONS: Position[] = [
  { id: "s1", symbol: "Qara", chain: "solana", pnlPercent: 3000, value: 31, closed: false, openedAt: mins(15) },
  { id: "s2", symbol: "MOCHI", chain: "bnb", pnlPercent: 128, value: 4.6, closed: false, openedAt: mins(90) },
  { id: "s3", symbol: "DUNE", chain: "solana", pnlPercent: -34, value: 0.66, closed: false, openedAt: mins(200) },
  { id: "s4", symbol: "PIXEL", chain: "base", pnlPercent: 12, value: 1.34, closed: true, openedAt: mins(600) },
];
