"use client";

import { ChangeEvent, ReactNode, useEffect, useRef, useState } from "react";
import { Play, Search } from "lucide-react";
import Modal, { field, pill } from "@/components/arena/Modal";
import { CustomSound, useTrackerStore } from "@/store/trackerStore";
import { chainOf, ChainKey } from "./data";

/* ---------- time and numbers ---------- */

/** Current time, or 0 during server render so server and browser HTML match. */
export function useNow(every = 15_000) {
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(id);
  }, [every]);
  return now;
}

export function ago(at: number | null, now: number) {
  if (!at || !now) return "—";
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  if (s < 2_592_000) return `${Math.floor(s / 86_400)}d`;
  if (s < 31_536_000) return `${Math.floor(s / 2_592_000)}M`;
  return `${Math.floor(s / 31_536_000)}y`;
}

export const compactUsd = (n: number) =>
  `$${new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n)}`;

export const formatAmount = (n: number) =>
  new Intl.NumberFormat("en-US", n >= 100_000
    ? { notation: "compact", maximumFractionDigits: 1 }
    : { maximumFractionDigits: n < 1 ? 4 : 2 }).format(n);

export const shortAddress = (a: string) => `${a.slice(0, 4)}…${a.slice(-4)}`;

export const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/* ---------- sounds ---------- */

export const BUILTIN_SOUNDS = ["Default", "Notification", "Kaching", "Bing", "Ding", "None"];

// [frequency in Hz, start in seconds, length in seconds]
const TONES: Record<string, [number, number, number][]> = {
  Default: [[660, 0, 0.12]],
  Notification: [[880, 0, 0.1], [1175, 0.12, 0.16]],
  Kaching: [[1319, 0, 0.07], [1760, 0.08, 0.25]],
  Bing: [[1047, 0, 0.3]],
  Ding: [[1568, 0, 0.45]],
};

let audio: AudioContext | null = null;

export function playSound(name: string, custom: CustomSound[]) {
  if (name === "None") return;
  const own = custom.find((s) => s.name === name);
  if (own?.src) {
    void new Audio(own.src).play().catch(() => {});
    return;
  }
  if (own?.phrase) {
    window.speechSynthesis?.speak(new SpeechSynthesisUtterance(own.phrase));
    return;
  }
  audio ??= new AudioContext();
  void audio.resume();
  for (const [hz, start, length] of TONES[name] ?? TONES.Default) {
    const osc = audio.createOscillator();
    const gain = audio.createGain();
    const t = audio.currentTime + start;
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.15, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + length);
    osc.connect(gain).connect(audio.destination);
    osc.start(t);
    osc.stop(t + length);
  }
}

/** One or more named sound choices, e.g. "Buy sound" and "Sell sound". */
export function SoundModal({ title, choices, onClose }: {
  title: string;
  choices: { label: string; value: string; onChange: (sound: string) => void }[];
  onClose: () => void;
}) {
  const custom = useTrackerStore((s) => s.customSounds);
  const addCustomSound = useTrackerStore((s) => s.addCustomSound);
  const [phrase, setPhrase] = useState("");
  const [error, setError] = useState("");
  const names = [...BUILTIN_SOUNDS, ...custom.map((s) => s.name)];

  const upload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (file.size > 300_000) return setError("Choose an audio file under 300 KB.");
    const reader = new FileReader();
    reader.onload = () => {
      addCustomSound({ name: file.name.replace(/\.[^.]+$/, "").slice(0, 24), src: String(reader.result) });
      setError("");
    };
    reader.readAsDataURL(file);
  };

  return (
    <Modal title={title} onClose={onClose}>
      {choices.map((choice) => (
        <div key={choice.label} className="mb-4">
          <div className="mb-2 flex items-center justify-between text-xs text-[#cfcfcf]">
            <span>{choice.label}</span>
            <button onClick={() => playSound(choice.value, custom)} className="flex items-center gap-1 text-[#F5C84C]">
              <Play size={11} /> Test
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {names.map((name) => (
              <button key={name} aria-pressed={choice.value === name} className={pill(choice.value === name)}
                onClick={() => { choice.onChange(name); playSound(name, custom); }}>
                {name}
              </button>
            ))}
          </div>
        </div>
      ))}

      <div className="space-y-3 border-t border-[#232323] pt-3">
        <label className="block text-[11px] text-[#9a9a9a]">Add custom sound (audio file, under 300 KB)
          <input type="file" accept="audio/*" onChange={upload} className={`${field} mt-1`} />
        </label>
        <form className="flex gap-2" onSubmit={(e) => {
          e.preventDefault();
          const text = phrase.trim();
          if (!text) return;
          addCustomSound({ name: `Voice: ${text.slice(0, 18)}`, phrase: text });
          setPhrase("");
        }}>
          <input value={phrase} onChange={(e) => setPhrase(e.target.value)} placeholder="Add voice: type what it should say" className={field} />
          <button className={pill(false)}>Add</button>
        </form>
        {error ? <p role="alert" className="text-[11px] text-red-400">{error}</p> : null}
      </div>
    </Modal>
  );
}

/* ---------- import and export ---------- */

export function downloadJson(filename: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export function ImportModal({ title, hint, onImport, onClose }: {
  title: string;
  hint: string;
  onImport: (text: string) => string;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [result, setResult] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <Modal title={title} onClose={onClose} footer={
      <button disabled={!text.trim()} onClick={() => setResult(onImport(text))}
        className="w-full rounded-full bg-[#F5C84C] py-2 text-xs font-bold text-black disabled:opacity-40">
        Import
      </button>
    }>
      <p className="mb-2 text-[11px] text-[#9a9a9a]">{hint}</p>
      <textarea aria-label="Import text" value={text} onChange={(e) => setText(e.target.value)} rows={8} className={`${field} font-mono`} />
      <input ref={fileRef} type="file" accept=".json,.txt,.csv" className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) setText(await file.text());
        }} />
      <button onClick={() => fileRef.current?.click()} className={`${pill(false)} mt-2`}>Choose a file</button>
      {result ? <p role="status" className="mt-2 text-xs text-[#F5C84C]">{result}</p> : null}
    </Modal>
  );
}

/** Reads a JSON array, or one entry per line. */
export function parseEntries(text: string): Record<string, unknown>[] {
  const trimmed = text.trim();
  if (trimmed.startsWith("[")) {
    try {
      const data = JSON.parse(trimmed);
      return Array.isArray(data) ? data.filter((d) => d && typeof d === "object") : [];
    } catch {
      return [];
    }
  }
  return trimmed.split("\n").map((line) => {
    const [first = "", ...rest] = line.split(",").map((part) => part.trim());
    return { value: first, label: rest.join(", ") };
  }).filter((e) => e.value);
}

/* ---------- small pieces ---------- */

/** Pass `decorative` when the chain's name is already written next to the icon. */
export function ChainIcon({ chain, size = 14, decorative }: { chain: ChainKey; size?: number; decorative?: boolean }) {
  const c = chainOf(chain);
  return <img src={c.icon} alt={decorative ? "" : c.label} title={decorative ? undefined : c.label} width={size} height={size} className="shrink-0 object-contain" style={{ width: size, height: size }} />;
}

export function IconButton({ label, onClick, active, children }: {
  label: string; onClick: () => void; active?: boolean; children: ReactNode;
}) {
  return (
    <button onClick={onClick} aria-label={label} title={label}
      className={`rounded-md p-1.5 transition hover:bg-[#1a1a1a] ${active ? "text-[#F5C84C]" : "text-[#6f6f6f] hover:text-white"}`}>
      {children}
    </button>
  );
}

export function Tabs<T extends string>({ tabs, value, onChange }: {
  tabs: { id: T; label: string }[]; value: T; onChange: (id: T) => void;
}) {
  return (
    <div role="tablist" className="flex gap-4">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={`border-b-2 py-2 text-xs font-semibold ${value === t.id ? "border-[#D4AF37] text-white" : "border-transparent text-[#777] hover:text-white"}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <label className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-[#292929] bg-[#0d0d0d] px-3 py-1.5 focus-within:border-[#D4AF37]">
      <Search size={13} className="shrink-0 text-[#666]" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} aria-label={placeholder}
        className="w-full min-w-0 bg-transparent text-xs text-white outline-none" />
    </label>
  );
}

export const Empty = ({ children }: { children: ReactNode }) => (
  <p className="p-8 text-center text-xs text-[#666]">{children}</p>
);

export function TokenImage({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return null;
  return <img src={src} alt="" width={16} height={16} onError={() => setFailed(true)} className="h-4 w-4 shrink-0 rounded-full object-cover" />;
}

export const Notice = ({ tone = "info", children }: { tone?: "info" | "error"; children: ReactNode }) => (
  <p role={tone === "error" ? "alert" : undefined}
    className={`border-y px-4 py-1.5 text-[11px] ${tone === "error" ? "border-[#3a1d1d] bg-[#170d0d] text-rose-300" : "border-[#2e2a1c] bg-[#14110a] text-[#c9b06a]"}`}>
    {children}
  </p>
);

export const outlineButton =
  "flex shrink-0 items-center gap-1.5 rounded-full border border-[#3a3420] px-3 py-1.5 text-xs font-semibold text-[#F5C84C] hover:bg-[#D4AF37]/10";
