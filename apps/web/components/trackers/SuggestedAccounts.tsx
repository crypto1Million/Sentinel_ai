"use client";

import { Check, Plus } from "lucide-react";
import { pill } from "@/components/arena/Modal";
import { useTrackerStore } from "@/store/trackerStore";
import type { Category } from "./data";
import { SUGGESTED } from "./suggested";

export default function SuggestedAccounts({ onTrack }: { onTrack: (accounts: { handle: string; category: Category }[]) => void }) {
  const accounts = useTrackerStore((s) => s.accounts);
  const tracked = new Set(accounts.map((a) => a.handle.toLowerCase()));

  return (
    <div className="min-h-0 flex-1 overflow-auto">
      <p className="px-4 py-2 text-[11px] text-[#8b8b8b]">
        Suggested accounts, picked by hand. X charges for each post read, so track only the ones you need.
      </p>
      {SUGGESTED.map((group) => {
        const rest = group.accounts.filter((a) => !tracked.has(a.handle.toLowerCase()));
        return (
          <section key={group.title} aria-label={group.title}>
            <div className="flex items-center justify-between border-y border-[#181818] bg-[#0d0d0d] px-4 py-1.5">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#D4AF37]">{group.title}</h2>
              <button disabled={!rest.length} onClick={() => onTrack(rest)} className={`${pill(false)} !py-0.5 text-[10px] disabled:opacity-40`}>
                Track all {group.accounts.length}
              </button>
            </div>
            {group.accounts.map((a) => {
              const on = tracked.has(a.handle.toLowerCase());
              return (
                <div key={a.handle} className="flex items-center gap-3 border-b border-[#141414] px-4 py-2 text-xs">
                  <span aria-hidden className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#2e2a1c] bg-[#14110a] font-bold text-[#F5C84C]">
                    {a.name[0]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{a.name}</div>
                    <a href={`https://x.com/${a.handle}`} target="_blank" rel="noreferrer" className="text-[11px] text-[#777] hover:text-white">
                      @{a.handle} ↗
                    </a>
                  </div>
                  <button disabled={on} aria-label={on ? `@${a.handle} is tracked` : `Track @${a.handle}`} onClick={() => onTrack([a])}
                    className={`flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] ${on ? "border-transparent text-[#666]" : "border-[#3a3420] text-[#F5C84C] hover:bg-[#D4AF37]/10"}`}>
                    {on ? <Check size={12} /> : <Plus size={12} />}{on ? "Tracked" : "Track"}
                  </button>
                </div>
              );
            })}
          </section>
        );
      })}
    </div>
  );
}
