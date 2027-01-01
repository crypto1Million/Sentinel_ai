// Accounts suggested in Top Tracked. Picked by hand; this is not a popularity ranking.
import type { Category } from "./data";

type Suggested = { handle: string; name: string; category: Category };

const list = (category: Category, entries: [string, string][]): Suggested[] =>
  entries.map(([handle, name]) => ({ handle, name, category }));

export const SUGGESTED: { title: string; accounts: Suggested[] }[] = [
  {
    title: "World and politics",
    accounts: list("Big", [
      ["elonmusk", "Elon Musk"], ["realDonaldTrump", "Donald Trump"], ["WhiteHouse", "The White House"],
      ["POTUS", "President of the United States"], ["JDVance", "JD Vance"], ["SECGov", "US SEC"],
      ["federalreserve", "Federal Reserve"],
    ]),
  },
  {
    title: "Exchanges",
    accounts: list("Crypto", [
      ["binance", "Binance"], ["cz_binance", "CZ"], ["heyibinance", "Yi He"], ["coinbase", "Coinbase"],
      ["brian_armstrong", "Brian Armstrong"], ["RobinhoodApp", "Robinhood"], ["vladtenev", "Vlad Tenev"],
    ]),
  },
  {
    title: "Chains",
    accounts: list("Crypto", [
      ["solana", "Solana"], ["base", "Base"], ["ethereum", "Ethereum"], ["BNBCHAIN", "BNB Chain"],
    ]),
  },
  {
    title: "Founders and builders",
    accounts: list("Dev", [
      ["toly", "Anatoly Yakovenko"], ["VitalikButerin", "Vitalik Buterin"], ["jessepollak", "Jesse Pollak"],
      ["a1lon9", "Alon, Pump.fun"],
    ]),
  },
  {
    title: "Memecoin tools",
    accounts: list("Crypto", [
      ["Pumpfun", "Pump.fun"], ["JupiterExchange", "Jupiter"], ["phantom", "Phantom"],
      ["dexscreener", "DEX Screener"], ["HyperliquidX", "Hyperliquid"],
    ]),
  },
  {
    title: "Traders and on-chain alerts",
    accounts: list("Trader", [
      ["blknoiz06", "Ansem"], ["MustStopMurad", "Murad"], ["zachxbt", "ZachXBT"],
      ["lookonchain", "Lookonchain"], ["WatcherGuru", "Watcher.Guru"], ["whale_alert", "Whale Alert"],
    ]),
  },
];
