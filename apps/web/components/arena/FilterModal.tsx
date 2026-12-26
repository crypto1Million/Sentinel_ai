"use client";

import { useState } from "react";
import { Download, RotateCcw, Upload } from "lucide-react";
import { useArenaStore } from "@/store/arenaStore";
import Modal, { field, pill } from "./Modal";
import { activeCount, emptyFilters, Filters, PROTOCOLS, QUOTES, RANGES, TOGGLES } from "./filters";
import { Stage, STAGES } from "./types";

const TABS = ["Protocols", "Audit", "$ Metrics", "Socials"] as const;
type Tab = (typeof TABS)[number];

export default function FilterModal({ initialStage, chain, onClose }: { initialStage: Stage; chain: string; onClose: () => void }) {
  const saved = useArenaStore((s) => s.filters);
  const setFilters = useArenaStore((s) => s.setFilters);
  const [stage, setStage] = useState(initialStage);
  const [draft, setDraft] = useState(saved);
  const [tab, setTab] = useState<Tab>("Protocols");
  const [search, setSearch] = useState("");
  const f = draft[stage];
  const update = (patch: Partial<Filters>) => setDraft({ ...draft, [stage]: { ...f, ...patch } });
  const flip = (list: string[], v: string) => (list.includes(v) ? list.filter((i) => i !== v) : [...list, v]);
  const show = (label: string) => label.toLowerCase().includes(search.toLowerCase());

  const toggles = (group: "audit" | "socials") => (
    <div className="mb-4 grid grid-cols-2 gap-2">
      {TOGGLES[group].filter(([, label]) => show(label)).map(([id, label]) => (
        <button key={id} onClick={() => update({ toggles: flip(f.toggles, id) })} className={pill(f.toggles.includes(id))}>{label}</button>
      ))}
    </div>
  );

  const ranges = (group: "metrics" | "audit" | "socials") =>
    RANGES[group].map(([heading, items]) => (
      <section key={heading} className="mb-4">
        <h3 className="mb-2 text-[10px] uppercase tracking-widest text-[#D4AF37]">{heading}</h3>
        <div className="grid grid-cols-2 gap-3">
          {items.filter(([, label]) => show(label)).map(([id, label]) => (
            <div key={id}>
              <p className="mb-1 text-[11px] text-[#cfcfcf]">{label}</p>
              <div className="flex gap-1">
                {(["min", "max"] as const).map((k) => (
                  <input key={k} aria-label={`${label} ${k}`} inputMode="decimal" placeholder={k === "min" ? "Min" : "Max"} value={f.ranges[id]?.[k] ?? ""} onChange={(e) => update({ ranges: { ...f.ranges, [id]: { ...f.ranges[id], [k]: e.target.value } } })} className={field} />
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    ));

  const exportFilters = () => navigator.clipboard?.writeText(JSON.stringify(draft));
  const importFilters = () => {
    const input = window.prompt("Paste exported filters");
    if (!input) return;
    try {
      const data = JSON.parse(input);
      setDraft(Object.fromEntries(STAGES.map((s) => [s.id, { ...emptyFilters(), ...data[s.id] }])) as typeof draft);
    } catch {
      window.alert("That is not a valid filter export.");
    }
  };

  return (
    <Modal title="Arena Filters" onClose={onClose} footer={
      <button onClick={() => { STAGES.forEach((s) => setFilters(s.id, draft[s.id])); onClose(); }} className="rounded-full bg-[#F5C84C] px-5 py-2 text-xs font-bold text-black">Apply filters</button>
    }>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {STAGES.map((s) => (
          <button key={s.id} onClick={() => setStage(s.id)} className={pill(stage === s.id)}>{s.label} ({activeCount(draft[s.id])})</button>
        ))}
        <span className="ml-auto flex gap-2 text-[#8b8b8b]">
          <button title="Copy filters" onClick={exportFilters}><Download size={14} /></button>
          <button title="Import filters" onClick={importFilters}><Upload size={14} /></button>
          <button title="Reset this column" onClick={() => setDraft({ ...draft, [stage]: emptyFilters() })}><RotateCcw size={14} /></button>
        </span>
      </div>
      <div className="mb-3 grid grid-cols-2 gap-3">
        <label className="text-[11px] text-[#9a9a9a]">Search Keywords<input value={f.keywords} onChange={(e) => update({ keywords: e.target.value })} placeholder="cat, dog" className={field} /></label>
        <label className="text-[11px] text-[#9a9a9a]">Exclude Keywords<input value={f.exclude} onChange={(e) => update({ exclude: e.target.value })} placeholder="comma separated" className={field} /></label>
      </div>
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search filters..." className={`${field} mb-3`} />
      <div className="mb-4 flex gap-2">
        {TABS.map((t) => <button key={t} onClick={() => setTab(t)} className={pill(tab === t)}>{t}</button>)}
      </div>

      {tab === "Protocols" ? (
        <>
          <div className="mb-5 flex flex-wrap gap-2">
            {(PROTOCOLS[chain] ?? []).filter(show).map((p) => (
              <button key={p} onClick={() => update({ protocols: flip(f.protocols, p) })} className={pill(f.protocols.includes(p))}>{p}</button>
            ))}
            {!PROTOCOLS[chain]?.length ? <p className="text-xs text-[#777]">No launchpads registered for this chain.</p> : null}
          </div>
          <div className="mb-2 flex justify-between text-xs text-[#cfcfcf]">
            Quote Tokens
            <button onClick={() => update({ quotes: f.quotes.length ? [] : [...QUOTES] })} className="text-[#F5C84C]">{f.quotes.length ? "Unselect All" : "Select All"}</button>
          </div>
          <div className="flex flex-wrap gap-2">
            {QUOTES.map((q) => <button key={q} onClick={() => update({ quotes: flip(f.quotes, q) })} className={pill(f.quotes.includes(q))}>{q}</button>)}
          </div>
        </>
      ) : null}
      {tab === "Audit" ? <>{toggles("audit")}{ranges("audit")}</> : null}
      {tab === "$ Metrics" ? ranges("metrics") : null}
      {tab === "Socials" ? (
        <>
          {toggles("socials")}
          <label className="mb-2 block text-[11px] text-[#9a9a9a]">Include Twitter handles<input value={f.includeHandles} onChange={(e) => update({ includeHandles: e.target.value })} placeholder="@one, @two" className={field} /></label>
          <label className="mb-4 block text-[11px] text-[#9a9a9a]">Exclude Twitter handles<input value={f.excludeHandles} onChange={(e) => update({ excludeHandles: e.target.value })} placeholder="@one, @two" className={field} /></label>
          {ranges("socials")}
        </>
      ) : null}
      <p className="mt-2 text-[10px] leading-4 text-[#666]">A filter hides tokens whose data does not include that field.</p>
    </Modal>
  );
}