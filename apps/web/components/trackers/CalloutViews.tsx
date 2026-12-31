"use client";

import { useState } from "react";
import { Bell, BellOff, Plus, Trash2 } from "lucide-react";
import Modal, { field, pill } from "@/components/arena/Modal";
import { useTrackerStore } from "@/store/trackerStore";
import { Caller, chainOf, CHAINS, ChainKey, walletKey } from "./data";
import { useLiveStore } from "./live";
import {
  ago, ChainIcon, compactUsd, Empty, IconButton, newId, Notice, outlineButton, SearchBox, shortAddress,
  SoundModal, Tabs, TokenImage, useNow,
} from "./shared";

export default function CalloutViews({ chains }: { chains: ChainKey[] }) {
  const { callers, addCaller, updateCaller, removeCaller, kolOnly, setKolOnly } = useTrackerStore();
  const [tab, setTab] = useState<"manager" | "calls">("manager");
  const [who, setWho] = useState<"all" | "mine">("all");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [soundFor, setSoundFor] = useState<string | null>(null);
  const feed = useLiveStore((s) => s.calls);
  const myCalls = useLiveStore((s) => s.myCalls);
  const status = useLiveStore((s) => s.status);
  const error = useLiveStore((s) => s.errors.callouts);
  const now = useNow();
  const q = query.trim().toLowerCase();

  const byKey = new Map(callers.map((c) => [walletKey(c.chain, c.address), c]));
  const rows = callers.filter((c) => (!chains.length || chains.includes(c.chain)) && (!q || c.name.toLowerCase().includes(q)));
  const calls = (who === "all" ? feed ?? [] : myCalls).flatMap((call) => {
    if (chains.length && !chains.includes(call.chain)) return [];
    const caller = byKey.get(walletKey(call.chain, call.wallet));
    const name = caller?.name ?? call.name;
    if (q && !name.toLowerCase().includes(q) && !call.symbol.toLowerCase().includes(q)) return [];
    return [{ ...call, name, tracked: Boolean(caller) }];
  });
  const lastCall = (c: Caller) =>
    myCalls.find((call) => walletKey(call.chain, call.wallet) === walletKey(c.chain, c.address))?.at ?? null;
  const soundCaller = callers.find((c) => c.id === soundFor);

  return (
    <>
      <div className="border-b border-[#232323] px-4">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: "manager", label: "Manager" }, { id: "calls", label: "Callouts Tracked" }]} />
      </div>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2">
        <SearchBox value={query} onChange={setQuery} placeholder={tab === "manager" ? "Search caller" : "Search caller or token"} />
        {tab === "manager" ? (
          <button onClick={() => setAdding(true)} className={outlineButton}><Plus size={13} />Add Caller</button>
        ) : (
          <div className="flex gap-1">
            <button aria-pressed={who === "all"} onClick={() => setWho("all")} className={pill(who === "all")}>All callers</button>
            <button aria-pressed={who === "mine"} onClick={() => setWho("mine")} className={pill(who === "mine")}>My callers</button>
            {who === "all" ? <button aria-pressed={kolOnly} onClick={() => setKolOnly(!kolOnly)} className={pill(kolOnly)}>KOL only</button> : null}
          </div>
        )}
      </div>

      {status && !status.callouts ? <Notice>Add GMGN_API_KEY to the API to load callouts.</Notice> : null}
      {error ? <Notice tone="error">{error}</Notice> : null}

      <div className="min-h-0 flex-1 overflow-auto">
        {tab === "manager" ? (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#0b0b0b] text-[11px] text-[#777]">
              <tr>
                <th className="px-4 py-2 font-medium">Added</th>
                <th className="px-2 py-2 font-medium">Caller</th>
                <th className="px-2 py-2 font-medium">Last Call</th>
                <th className="px-2 py-2"><span className="sr-only">Alerts and remove</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="border-t border-[#181818] hover:bg-[#101010]">
                  <td className="px-4 py-2 text-[#999]">
                    <span className="flex items-center gap-2"><ChainIcon chain={c.chain} />{ago(c.addedAt, now)}</span>
                  </td>
                  <td className="px-2 py-2">
                    <div className="font-semibold">{c.name}</div>
                    <div className="text-[11px] text-[#666]">{shortAddress(c.address)}</div>
                  </td>
                  <td className="px-2 py-2 text-[#999]">{ago(lastCall(c), now)}</td>
                  <td className="whitespace-nowrap px-2 py-2 pr-4 text-right">
                    <IconButton label={`Alert sound for ${c.name}`} active={c.sound !== "None"} onClick={() => setSoundFor(c.id)}>
                      {c.sound === "None" ? <BellOff size={14} /> : <Bell size={14} />}
                    </IconButton>
                    <IconButton label={`Remove ${c.name}`} onClick={() => removeCaller(c.id)}><Trash2 size={14} /></IconButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          calls.map((call) => (
            <article key={call.id} className="border-t border-[#181818] px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <ChainIcon chain={call.chain} />
                <TokenImage src={call.image} />
                <a href={call.url} target="_blank" rel="noreferrer" className="font-semibold hover:underline">{call.symbol}</a>
                {call.market_cap ? <span className="text-[#999]">called at {compactUsd(call.market_cap)}</span> : null}
                {call.multiplier !== null ? (
                  <span className={call.multiplier >= 1 ? "text-emerald-400" : "text-red-400"}>{call.multiplier.toFixed(2)}×</span>
                ) : null}
                <span className="ml-auto text-[#666]">{call.name}{call.is_kol ? " · KOL" : ""} · {ago(call.at, now)}</span>
                {!call.tracked ? (
                  <button onClick={() => addCaller({ id: newId(), name: call.name, chain: call.chain, address: call.wallet, addedAt: Date.now(), sound: "Default" })}
                    className="rounded border border-[#3a3420] px-1.5 text-[10px] text-[#F5C84C]">Track</button>
                ) : null}
              </div>
              {call.text ? <p className="mt-1 break-words text-[#bbb]">{call.text}</p> : null}
            </article>
          ))
        )}
        {tab === "manager" && !rows.length ? <Empty>{callers.length ? "No callers match." : "No callers yet. Add one, or press Track on a callout."}</Empty> : null}
        {tab === "calls" && !calls.length ? (
          <Empty>{who === "all" && feed === null ? "Loading callouts…" : "No callouts to show."}</Empty>
        ) : null}
      </div>

      {adding ? <AddCaller onAdd={addCaller} onClose={() => setAdding(false)} /> : null}
      {soundCaller ? (
        <SoundModal title={`Alerts for ${soundCaller.name}`} onClose={() => setSoundFor(null)} choices={[
          { label: "Callout sound", value: soundCaller.sound, onChange: (v) => updateCaller(soundCaller.id, { sound: v }) },
        ]} />
      ) : null}
    </>
  );
}

function AddCaller({ onAdd, onClose }: { onAdd: (c: Caller) => boolean; onClose: () => void }) {
  const [chain, setChain] = useState<ChainKey>("solana");
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const submit = () => {
    const a = address.trim();
    const valid = chain === "solana" ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a) : /^0x[0-9a-fA-F]{40}$/.test(a);
    if (!valid) return setError(`Enter the caller's ${chainOf(chain).label} wallet address.`);
    if (!onAdd({ id: newId(), name: name.trim() || shortAddress(a), chain, address: a, addedAt: Date.now(), sound: "Default" })) {
      return setError("You already track this caller.");
    }
    onClose();
  };

  return (
    <Modal title="Add Caller" onClose={onClose} footer={
      <button onClick={submit} className="w-full rounded-full bg-[#F5C84C] py-2 text-xs font-bold text-black">Add Caller</button>
    }>
      <div className="mb-3 flex flex-wrap gap-2">
        {CHAINS.map((c) => (
          <button key={c.id} aria-pressed={chain === c.id} onClick={() => { setChain(c.id); setError(""); }}
            className={`${pill(chain === c.id)} flex items-center gap-1.5`}>
            <ChainIcon chain={c.id} size={12} decorative />{c.label}
          </button>
        ))}
      </div>
      <label className="block text-[11px] text-[#9a9a9a]">Wallet the caller posts callouts from
        <input value={address} onChange={(e) => { setAddress(e.target.value); setError(""); }} className={`${field} mt-1 font-mono`} />
      </label>
      <label className="mt-3 block text-[11px] text-[#9a9a9a]">Name (optional)
        <input value={name} maxLength={32} onChange={(e) => setName(e.target.value)} className={`${field} mt-1`} />
      </label>
      {error ? <p role="alert" className="mt-2 text-[11px] text-red-400">{error}</p> : null}
    </Modal>
  );
}
