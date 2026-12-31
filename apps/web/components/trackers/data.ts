// Types for the Trackers page. What the user adds is saved in the browser;
// balances, trades, posts and callouts come from the API.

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
  buySound: string;
  sellSound: string;
};

export type Caller = {
  id: string;
  name: string;
  chain: ChainKey;
  address: string; // the wallet the caller posts callouts from
  addedAt: number;
  sound: string;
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

/* ---------- returned by the API ---------- */

export type WalletLive = { chain: ChainKey; address: string; balance: number | null; last_active: number | null };

export type Trade = {
  id: string;
  chain: ChainKey;
  wallet: string;
  side: "buy" | "sell";
  token_address: string;
  symbol: string;
  image: string | null;
  token_amount: number;
  native_amount: number | null;
  market_cap: number | null; // today's value
  at: number;
  tx_url: string;
};

export type Post = {
  id: string;
  handle: string;
  type: EventType;
  text: string;
  quoted: string | null;
  at: number;
  url: string;
};

export type Callout = {
  id: string;
  chain: ChainKey;
  wallet: string;
  name: string;
  symbol: string;
  image: string | null;
  market_cap: number | null; // when the call was made
  multiplier: number | null;
  text: string;
  at: number;
  is_kol: boolean;
  url: string;
};

export type Position = {
  id: string;
  chain: ChainKey;
  symbol: string;
  pnl_percent: number;
  value: number;
  closed: boolean;
  opened_at: number;
};

export type SourceStatus = {
  solana_rpc: "custom" | "helius" | "public";
  evm_history: boolean;
  x_posts: boolean;
  callouts: boolean;
};

/** EVM addresses ignore case; Solana addresses do not. */
export const walletKey = (chain: ChainKey, address: string) =>
  `${chain}:${chain === "solana" ? address : address.toLowerCase()}`;
