"use client";

import { useState } from "react";
import { Bell, BellOff, Check, Copy, Download, Plus, Trash2, Upload, Wallet as WalletIcon } from "lucide-react";
import Modal, { field, pill } from "@/components/arena/Modal";
import { useTrackerStore } from "@/store/trackerStore";
import CalloutViews from "./CalloutViews";
import { chainOf, CHAINS, ChainKey, Wallet, walletKey } from "./data";
import { useLiveStore } from "./live";
import {
  ago, ChainIcon, compactUsd, downloadJson, Empty, formatAmount, IconButton, ImportModal, newId,
  Notice, outlineButton, parseEntries, SearchBox, shortAddress, SoundModal, Tabs, TokenImage, useNow,
} from "./shared";

const SOLANA = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const EVM = /^0x[0-9a-fA-F]{40}$/;

const validFor = (address: string, chain: ChainKey) => (chain === "solana" ? SOLANA : EVM).test(address);

function makeWallet(address: string, name: string, chain: ChainKey): Wallet {
  return {
    id: newId(), address, chain, name: name || shortAddress(address),
    addedAt: Date.now(), buySound: "Default", sellSound: "Default",
  };
}

export default function WalletSide() {
  const [mode, setMode] = useState<"wallet" | "callout">("wallet");
  const chains = useTrackerStore((s) => s.chains);
  const toggleChain = useTrackerStore((s) => s.toggleChain);

  return (
    <section aria-label="Wallet and callout tracker" className="flex min-h-[460px] flex-col border-[#232323] lg:min-h-0 lg:border-r">
      <div className="flex flex-wrap items-center gap-3 px-4 pt-3">
        <div className="flex rounded-full border border-[#292929] bg-[#0f0f0f] p-1">
          {(["wallet", "callout"] as const).map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => setMode(m)}
              className={`rounded-full px-4 py-1 text-xs font-bold capitalize ${mode === m ? "bg-[#F5C84C] text-black" : "text-[#8b8b8b] hover:text-white"}`}>
              {m}
            </button>
          ))}
        </div>

        <WalletIcon size={16} className="text-[#8b8b8b]" />

        <div className="flex gap-1 rounded-full border border-[#292929] bg-[#0f0f0f] p-1">
          {CHAINS.map((c) => {
            const on = chains.includes(c.id);
            return (
              <button key={c.id} title={c.label} aria-label={c.label} aria-pressed={on} onClick={() => toggleChain(c.id)}
                className={`rounded-full border p-1.5 ${on ? "border-[#D4AF37] bg-[#D4AF37]/10" : `border-transparent hover:opacity-100 ${chains.length ? "opacity-35" : ""}`}`}>
                <ChainIcon chain={c.id} />
              </button>
            );
          })}
        </div>
        <span className="text-[11px] text-[#666]">
          {chains.length === 0 || chains.length === CHAINS.length ? "All 5 chains" : `${chains.length} of 5 chains`}
        </span>
      </div>

      {mode === "wallet" ? <WalletViews chains={chains} /> : <CalloutViews chains={chains} />}
    </section>
  );
}

type SortKey = "addedAt" | "balance" | "lastActiveAt";

function WalletViews({ chains }: { chains: ChainKey[] }) {
  const { wallets, addWallets, updateWallet, removeWallet, clearWallets } = useTrackerStore();
  const [tab, setTab] = useState<"manager" | "trades">("manager");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("addedAt");
  const [side, setSide] = useState<"all" | "buy" | "sell">("all");
  const [modal, setModal] = useState<"add" | "import" | "clear" | null>(null);
  const [soundFor, setSoundFor] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const now = useNow();

  const inChain = (chain: ChainKey) => !chains.length || chains.includes(chain);
  const q = query.trim().toLowerCase();

  const live = useLiveStore((s) => s.wallets);
  const allTrades = useLiveStore((s) => s.trades);
  const errors = useLiveStore((s) => s.errors);
  const status = useLiveStore((s) => s.status);

  const liveOf = (w: Wallet) => live[walletKey(w.chain, w.address)];
  const value = (w: Wallet) =>
    sort === "addedAt" ? w.addedAt : sort === "balance" ? liveOf(w)?.balance ?? -1 : liveOf(w)?.last_active ?? -1;
  const rows = wallets
    .filter((w) => inChain(w.chain) && (!q || w.name.toLowerCase().includes(q) || w.address.toLowerCase().includes(q)))
    .sort((a, b) => value(b) - value(a));

  const byId = new Map(wallets.map((w) => [w.id, w]));
  const byKey = new Map(wallets.map((w) => [walletKey(w.chain, w.address), w]));
  const needsHistoryKey = status && !status.evm_history && wallets.some((w) => w.chain !== "solana" && inChain(w.chain));
  const trades = (allTrades ?? []).flatMap((t) => {
    const wallet = byKey.get(walletKey(t.chain, t.wallet));
    if (!wallet || !inChain(wallet.chain) || (side !== "all" && t.side !== side)) return [];
    if (q && !wallet.name.toLowerCase().includes(q) && !t.symbol.toLowerCase().includes(q)) return [];
    return [{ ...t, wallet }];
  });

  const copy = async (address: string) => {
    try {
      await navigator.clipboard.writeText(address);
      setCopied(address);
      setTimeout(() => setCopied(""), 1200);
    } catch {
      setCopied("");
    }
  };

  const importWallets = (text: string) => {
    const entries = parseEntries(text);
    const valid: Wallet[] = [];
    for (const e of entries) {
      const address = String(e.address ?? e.trackedWalletAddress ?? e.value ?? "").trim();
      const fallback: ChainKey = address.startsWith("0x") ? "ethereum" : "solana";
      const chain = CHAINS.find((c) => c.id === e.chain)?.id ?? fallback;
      if (!validFor(address, chain)) continue;
      const wallet = makeWallet(address, String(e.name ?? e.label ?? "").trim(), chain);
      if (typeof e.buySound === "string") wallet.buySound = e.buySound;
      if (typeof e.sellSound === "string") wallet.sellSound = e.sellSound;
      valid.push(wallet);
    }
    const added = addWallets(valid);
    return `Added ${added}. Skipped ${entries.length - added} (invalid or already tracked).`;
  };

  const sortHeader = (key: SortKey, label: string) => (
    <th className="px-2 py-2 font-medium">
      <button onClick={() => setSort(key)} className={sort === key ? "text-[#F5C84C]" : "hover:text-white"}>
        {label}{sort === key ? " ↓" : ""}
      </button>
    </th>
  );

  const soundWallet = soundFor ? byId.get(soundFor) : undefined;

  return (
    <>
      <div className="border-b border-[#232323] px-4">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: "manager", label: "Manager" }, { id: "trades", label: "Trades Tracked" }]} />
      </div>

      <div className="flex flex-wrap items-center gap-2 px-4 py-2">
        <SearchBox value={query} onChange={setQuery} placeholder={tab === "manager" ? "Search name or address" : "Search wallet or token"} />
        {tab === "manager" ? (
          <>
            <button onClick={() => setModal("add")} className={outlineButton}><Plus size={13} />Add Wallet</button>
            <IconButton label="Import wallets" onClick={() => setModal("import")}><Upload size={14} /></IconButton>
            <IconButton label="Export wallets" onClick={() => downloadJson("sentinel-wallets.json",
              wallets.map(({ name, address, chain, buySound, sellSound }) => ({ name, address, chain, buySound, sellSound })))}>
              <Download size={14} />
            </IconButton>
            <IconButton label="Remove all wallets" onClick={() => setModal("clear")}><Trash2 size={14} /></IconButton>
          </>
        ) : (
          <div className="flex gap-1">
            {(["all", "buy", "sell"] as const).map((s) => (
              <button key={s} aria-pressed={side === s} onClick={() => setSide(s)} className={pill(side === s)}>
                {s === "all" ? "All" : s === "buy" ? "Buys" : "Sells"}
              </button>
            ))}
          </div>
        )}
      </div>

      {errors[tab === "manager" ? "wallets" : "trades"] ? <Notice tone="error">{errors[tab === "manager" ? "wallets" : "trades"]}</Notice> : null}
      {needsHistoryKey ? <Notice>Add ALCHEMY_API_KEY to the API to see trades and last activity on Base, Ethereum, BNB and Robinhood. Balances work without it.</Notice> : null}

      <div className="min-h-0 flex-1 overflow-auto">
        {tab === "manager" ? (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#0b0b0b] text-[11px] text-[#777]">
              <tr>
                {sortHeader("addedAt", "Added")}
                <th className="px-2 py-2 font-medium">Name</th>
                {sortHeader("balance", "Balance")}
                {sortHeader("lastActiveAt", "Last Active")}
                <th className="px-2 py-2"><span className="sr-only">Alerts and remove</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((w) => (
                <tr key={w.id} className="border-t border-[#181818] hover:bg-[#101010]">
                  <td className="whitespace-nowrap px-2 py-2 pl-4 text-[#999]">
                    <span className="flex items-center gap-2"><ChainIcon chain={w.chain} />{ago(w.addedAt, now)}</span>
                  </td>
                  <td className="px-2 py-2">
                    <div className="font-semibold">{w.name}</div>
                    <button onClick={() => copy(w.address)} title="Copy address" className="flex items-center gap-1 text-[11px] text-[#666] hover:text-white">
                      {shortAddress(w.address)}
                      {copied === w.address ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} />}
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2">
                    {liveOf(w)?.balance == null ? <span className="text-[#666]">—</span> : (
                      <span className="flex items-center gap-1.5" title={chainOf(w.chain).unit}><ChainIcon chain={w.chain} size={12} />{formatAmount(liveOf(w).balance!)}</span>
                    )}
                  </td>
                  <td className="px-2 py-2 text-[#999]">{ago(liveOf(w)?.last_active ?? null, now)}</td>
                  <td className="whitespace-nowrap px-2 py-2 pr-4 text-right">
                    <IconButton label={`Alert sounds for ${w.name}`} active={w.buySound !== "None" || w.sellSound !== "None"} onClick={() => setSoundFor(w.id)}>
                      {w.buySound === "None" && w.sellSound === "None" ? <BellOff size={14} /> : <Bell size={14} />}
                    </IconButton>
                    <IconButton label={`Remove ${w.name}`} onClick={() => removeWallet(w.id)}><Trash2 size={14} /></IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#0b0b0b] text-[11px] text-[#777]">
              <tr>
                <th className="px-4 py-2 font-medium">Time</th>
                <th className="px-2 py-2 font-medium">Wallet</th>
                <th className="px-2 py-2 font-medium">Token</th>
                <th className="px-2 py-2 font-medium">Amount</th>
                <th className="px-4 py-2 text-right font-medium">MC now</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => (
                <tr key={t.id} className="border-t border-[#181818] hover:bg-[#101010]">
                  <td className="px-4 py-2.5 text-[#999]">{ago(t.at, now)}</td>
                  <td className="px-2 py-2.5">
                    <span className="flex items-center gap-1.5"><ChainIcon chain={t.wallet.chain} size={12} />{t.wallet.name}</span>
                  </td>
                  <td className="px-2 py-2.5 font-semibold">
                    <a href={t.tx_url} target="_blank" rel="noreferrer" title="Open the transaction" className="flex items-center gap-1.5 hover:underline">
                      <span className={t.side === "buy" ? "text-emerald-400" : "text-red-400"}>{t.side === "buy" ? "Buy" : "Sell"}</span>
                      <TokenImage src={t.image} />
                      {t.symbol}
                    </a>
                  </td>
                  <td className="whitespace-nowrap px-2 py-2.5">
                    {t.native_amount === null ? "—" : `${formatAmount(t.native_amount)} ${chainOf(t.chain).unit}`}
                  </td>
                  <td className="px-4 py-2.5 text-right text-[#999]">{t.market_cap ? compactUsd(t.market_cap) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {tab === "manager" && !rows.length ? <Empty>{wallets.length ? "No wallets match." : "No wallets yet. Add or import one."}</Empty> : null}
        {tab === "trades" && !trades.length ? (
          <Empty>{!wallets.length ? "Add a wallet to see its trades." : allTrades === null ? "Loading trades…" : "No recent trades for these wallets."}</Empty>
        ) : null}
      </div>

      {modal === "add" ? <AddWallet onAdd={(w) => addWallets([w]) > 0} onClose={() => setModal(null)} /> : null}
      {modal === "import" ? (
        <ImportModal title="Import wallets" onImport={importWallets} onClose={() => setModal(null)}
          hint="Paste a JSON array (address, name, chain) or one wallet per line: address, name. 0x addresses without a chain are added to Ethereum." />
      ) : null}
      {modal === "clear" ? (
        <Modal title="Remove all wallets?" onClose={() => setModal(null)} footer={
          <>
            <button onClick={() => setModal(null)} className={pill(false)}>Cancel</button>
            <button onClick={() => { clearWallets(); setModal(null); }} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white">Remove {wallets.length}</button>
          </>
        }>
          <p className="text-xs text-[#aaa]">This removes every tracked wallet from this browser. Export first if you want a copy.</p>
        </Modal>
      ) : null}
      {soundWallet ? (
        <SoundModal title={`Alerts for ${soundWallet.name}`} onClose={() => setSoundFor(null)} choices={[
          { label: "Buy sound", value: soundWallet.buySound, onChange: (v) => updateWallet(soundWallet.id, { buySound: v }) },
          { label: "Sell sound", value: soundWallet.sellSound, onChange: (v) => updateWallet(soundWallet.id, { sellSound: v }) },
        ]} />
      ) : null}
    </>
  );
}

function AddWallet({ onAdd, onClose }: { onAdd: (w: Wallet) => boolean; onClose: () => void }) {
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [chain, setChain] = useState<ChainKey>("solana");
  const [error, setError] = useState("");

  const submit = () => {
    const a = address.trim();
    if (!validFor(a, chain)) {
      return setError(chain === "solana"
        ? "That is not a Solana address. For a 0x address, pick an EVM chain."
        : `A ${chainOf(chain).label} address starts with 0x and has 42 characters.`);
    }
    if (!onAdd(makeWallet(a, name.trim(), chain))) return setError("You already track this wallet on this chain.");
    onClose();
  };

  return (
    <Modal title="Add Wallet" onClose={onClose} footer={
      <button onClick={submit} className="w-full rounded-full bg-[#F5C84C] py-2 text-xs font-bold text-black">Add Wallet</button>
    }>
      <div className="mb-3 flex flex-wrap gap-2">
        {CHAINS.map((c) => (
          <button key={c.id} aria-pressed={chain === c.id} onClick={() => { setChain(c.id); setError(""); }}
            className={`${pill(chain === c.id)} flex items-center gap-1.5`}>
            <ChainIcon chain={c.id} size={12} decorative />{c.label}
          </button>
        ))}
      </div>
      <label className="block text-[11px] text-[#9a9a9a]">Wallet address
        <input value={address} onChange={(e) => { setAddress(e.target.value); setError(""); }} className={`${field} mt-1 font-mono`} />
      </label>
      <label className="mt-3 block text-[11px] text-[#9a9a9a]">Name (optional)
        <input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} className={`${field} mt-1`} />
      </label>
      {error ? <p role="alert" className="mt-2 text-[11px] text-red-400">{error}</p> : null}
    </Modal>
  );
}
