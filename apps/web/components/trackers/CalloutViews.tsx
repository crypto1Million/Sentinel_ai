"use client";

import { useState } from "react";
import { Bell, BellOff, Plus, Trash2 } from "lucide-react";
import Modal, { field, pill } from "@/components/arena/Modal";
import { useTrackerStore } from "@/store/trackerStore";
import { Caller, ChainKey, SAMPLE_CALLOUTS } from "./data";
import {
  ago, ChainIcon, compactUsd, Empty, IconButton, newId, outlineButton, SearchBox, SoundModal, Tabs, useNow,
} from "./shared";

const SOURCES: Caller["source"][] = ["pump.fun", "GMGN", "Axiom", "Manual"];

export default function CalloutViews({ chains }: { chains: ChainKey[] }) {
  const { callers, addCaller, updateCaller, removeCaller } = useTrackerStore();
  const [tab, setTab] = useState<"manager" | "calls">("manager");
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [soundFor, setSoundFor] = useState<string | null>(null);
  const now = useNow();
  const q = query.trim().toLowerCase();

  const rows = callers.filter((c) => !q || c.name.toLowerCase().includes(q));
  const byId = new Map(callers.map((c) => [c.id, c]));
  const calls = SAMPLE_CALLOUTS.flatMap((call) => {
    const caller = byId.get(call.callerId);
    if (!caller || (chains.length && !chains.includes(call.chain))) return [];
    if (q && !caller.name.toLowerCase().includes(q) && !call.symbol.toLowerCase().includes(q)) return [];
    return [{ ...call, caller }];
  });
  const soundCaller = soundFor ? byId.get(soundFor) : undefined;

  return (
    <>
      <div className="border-b border-[#232323] px-4">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: "manager", label: "Manager" }, { id: "calls", label: "Callouts Tracked" }]} />
      </div>
      <div className="flex items-center gap-2 px-4 py-2">
        <SearchBox value={query} onChange={setQuery} placeholder={tab === "manager" ? "Search caller" : "Search caller or token"} />
        {tab === "manager" ? <button onClick={() => setAdding(true)} className={outlineButton}><Plus size={13} />Add Caller</button> : null}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {tab === "manager" ? (
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#0b0b0b] text-[11px] text-[#777]">
              <tr>
                <th className="px-4 py-2 font-medium">Added</th>
                <th className="px-2 py-2 font-medium">Caller</th>
                <th className="px-2 py-2 font-medium">Source</th>
                <th className="px-2 py-2 font-medium">Last Active</th>
                <th className="px-2 py-2"><span className="sr-only">Alerts and remove</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id} className="border-t border-[#181818] hover:bg-[#101010]">
                  <td className="px-4 py-3 text-[#999]">{ago(c.addedAt, now)}</td>
                  <td className="px-2 py-3 font-semibold">{c.name}</td>
                  <td className="px-2 py-3 text-[#999]">{c.source}</td>
                  <td className="px-2 py-3 text-[#999]">{ago(c.lastActiveAt, now)}</td>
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
              <div className="flex items-center gap-2">
                <ChainIcon chain={call.chain} />
                <span className="font-semibold">{call.symbol}</span>
                <span className="text-[#999]">{compactUsd(call.marketCap)} MC</span>
                <span className="ml-auto text-[#666]">{call.caller.name} · {ago(call.at, now)}</span>
              </div>
              <p className="mt-1 text-[#bbb]">{call.text}</p>
            </article>
          ))
        )}
        {tab === "manager" && !rows.length ? <Empty>No callers to show.</Empty> : null}
        {tab === "calls" && !calls.length ? <Empty>No callouts to show.</Empty> : null}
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
  const [name, setName] = useState("");
  const [source, setSource] = useState<Caller["source"]>("pump.fun");
  const [error, setError] = useState("");

  const submit = () => {
    const n = name.trim();
    if (!n) return setError("Enter the caller's name.");
    if (!onAdd({ id: newId(), name: n, source, addedAt: Date.now(), lastActiveAt: null, sound: "Default" })) {
      return setError("You already track this caller.");
    }
    onClose();
  };

  return (
    <Modal title="Add Caller" onClose={onClose} footer={
      <button onClick={submit} className="w-full rounded-full bg-[#F5C84C] py-2 text-xs font-bold text-black">Add Caller</button>
    }>
      <div className="mb-3 flex flex-wrap gap-2">
        {SOURCES.map((s) => <button key={s} aria-pressed={source === s} onClick={() => setSource(s)} className={pill(source === s)}>{s}</button>)}
      </div>
      <label className="block text-[11px] text-[#9a9a9a]">Caller name
        <input value={name} maxLength={32} onChange={(e) => { setName(e.target.value); setError(""); }} className={`${field} mt-1`} />
      </label>
      {error ? <p role="alert" className="mt-2 text-[11px] text-red-400">{error}</p> : null}
    </Modal>
  );
}
