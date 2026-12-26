"use client";

import { DISPLAY_OPTIONS, Display, useArenaStore } from "@/store/arenaStore";
import Modal, { field, pill } from "./Modal";

const LABELS: Record<keyof Display, string> = {
  metricsSize: "Metrics Size", socialsSize: "Socials Size", tables: "Spaced Tables",
  searchBar: "Show Search Bar", imageShape: "Image Shape", progress: "Progress Bar",
  volume: "Volume Placement", marketCap: "Round Market Caps", bondingHover: "Bonding % on Hover",
};

export function DisplayModal({ onClose }: { onClose: () => void }) {
  const { display, setDisplay } = useArenaStore();
  return (
    <Modal title="Arena Display" onClose={onClose}>
      {(Object.keys(DISPLAY_OPTIONS) as (keyof Display)[]).map((key) => (
        <div key={key} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1d1d1d] py-3">
          <span className="text-xs text-[#cfcfcf]">{LABELS[key]}</span>
          <div className="flex gap-2">
            {DISPLAY_OPTIONS[key].map((v) => <button key={v} onClick={() => setDisplay(key, v)} className={pill(display[key] === v)}>{v}</button>)}
          </div>
        </div>
      ))}
    </Modal>
  );
}
