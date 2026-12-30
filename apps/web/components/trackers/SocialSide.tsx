"use client";

import { useState } from "react";
import {
  Bell, BellOff, Download, Heart, Highlighter, MessageSquare, PenLine, Pin, Plus, Quote, Repeat2, Trash2, Upload,
} from "lucide-react";
import { field, pill } from "@/components/arena/Modal";
import { useTrackerStore } from "@/store/trackerStore";
import { Account, CATEGORIES, Category, EVENTS, EventType, SAMPLE_POSTS, SAMPLE_TOP } from "./data";
import {
  ago, downloadJson, Empty, IconButton, ImportModal, newId, outlineButton, parseEntries, SearchBox,
  SoundModal, Tabs, useNow,
} from "./shared";

const EVENT_ICONS: Record<EventType, typeof Heart> = {
  tweet: PenLine, repost: Repeat2, quote: Quote, reply: MessageSquare, like: Heart,
};

const VERB: Record<EventType, string> = {
  tweet: "tweeted", repost: "reposted", quote: "quoted", reply: "replied", like: "liked",
};

export const LIKES_NOTE = "X has kept likes private since June 2024, so like alerts may get no data.";

const HANDLE = /^[A-Za-z0-9_]{1,15}$/;
const cleanHandle = (value: string) => value.trim().replace(/^(https?:\/\/)?(x|twitter)\.com\//i, "").replace(/^@/, "");

const makeAccount = (handle: string, category: Category): Account => ({
  id: newId(), handle, category, events: ["tweet", "repost", "quote", "reply"],
  sound: "Default", highlight: false, pinned: false,
});

/** Posts from tracked accounts, newest first. */
export function PostList({ types, keywords = [], onlyMatches = false }: {
  types?: EventType[]; keywords?: string[]; onlyMatches?: boolean;
}) {
  const accounts = useTrackerStore((s) => s.accounts);
  const now = useNow();
  const byHandle = new Map(accounts.map((a) => [a.handle.toLowerCase(), a]));

  const posts = SAMPLE_POSTS.flatMap((post) => {
    const account = byHandle.get(post.handle.toLowerCase());
    if (!account || !account.events.includes(post.type) || (types && !types.includes(post.type))) return [];
    const content = `${post.text} ${post.quoted ?? ""}`.toLowerCase();
    const match = keywords.some((k) => content.includes(k));
    if (onlyMatches && keywords.length && !match) return [];
    return [{ ...post, account, match }];
  });

  if (!posts.length) return <Empty>{types?.length === 1 && types[0] === "like" ? LIKES_NOTE : "No posts to show."}</Empty>;

  return (
    <>
      {posts.map((p) => (
        <article key={p.id} className={`border-b border-l-2 border-b-[#181818] px-4 py-3 text-xs ${p.account.highlight ? "border-l-[#D4AF37]" : "border-l-transparent"} ${p.match ? "bg-[#D4AF37]/10" : ""}`}>
          <div className="flex items-center gap-2">
            <span className="font-semibold">@{p.handle}</span>
            <span className="text-[#777]">{VERB[p.type]}</span>
            <span className="rounded border border-[#292929] px-1 text-[10px] text-[#888]">{p.account.category}</span>
            <span className="ml-auto text-[#666]">{ago(p.at, now)}</span>
          </div>
          <p className="mt-1.5 text-[#ddd]">{p.text}</p>
          {p.quoted ? <p className="mt-2 rounded-lg border border-[#232323] px-3 py-2 text-[#999]">{p.quoted}</p> : null}
        </article>
      ))}
    </>
  );
}

export default function SocialSide() {
  const { accounts, addAccounts, updateAccount, removeAccount, clearAccounts } = useTrackerStore();
  const [tab, setTab] = useState<"list" | "top" | "posts">("list");
  const [importing, setImporting] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "All">("All");
  const [newHandle, setNewHandle] = useState("");
  const [newCategory, setNewCategory] = useState<Category>("Trader");
  const [error, setError] = useState("");
  const [postType, setPostType] = useState<EventType | "all">("all");
  const [soundFor, setSoundFor] = useState<string | null>(null);

  const q = query.trim().replace(/^@/, "").toLowerCase();
  const rows = accounts
    .filter((a) => (category === "All" || a.category === category) && (!q || a.handle.toLowerCase().includes(q)))
    .sort((a, b) => Number(b.pinned) - Number(a.pinned));
  const tracked = new Set(accounts.map((a) => a.handle.toLowerCase()));
  const soundAccount = accounts.find((a) => a.id === soundFor);

  const add = () => {
    const handle = cleanHandle(newHandle);
    if (!HANDLE.test(handle)) return setError("Enter an X handle: up to 15 letters, numbers or _.");
    if (!addAccounts([makeAccount(handle, newCategory)])) return setError("You already track this handle.");
    setNewHandle("");
    setError("");
  };

  const importAccounts = (text: string) => {
    const entries = parseEntries(text);
    const valid: Account[] = [];
    for (const e of entries) {
      const handle = cleanHandle(String(e.handle ?? e.value ?? ""));
      if (!HANDLE.test(handle)) continue;
      const wanted = String(e.category ?? e.label ?? "").toLowerCase();
      const account = makeAccount(handle, CATEGORIES.find((c) => c.toLowerCase() === wanted) ?? "Crypto");
      if (Array.isArray(e.events)) account.events = EVENTS.map((x) => x.id).filter((id) => (e.events as unknown[]).includes(id));
      valid.push(account);
    }
    const added = addAccounts(valid);
    return `Added ${added}. Skipped ${entries.length - added} (invalid or already tracked).`;
  };

  const toggleEvent = (a: Account, event: EventType) =>
    updateAccount(a.id, { events: a.events.includes(event) ? a.events.filter((e) => e !== event) : [...a.events, event] });

  return (
    <section aria-label="Social tracker" className="flex min-h-[460px] flex-col lg:min-h-0">
      <div className="flex justify-end gap-2 px-4 pt-3">
        <button onClick={() => setImporting(true)} className={outlineButton}><Upload size={13} />Import</button>
        <button onClick={() => downloadJson("sentinel-handles.json", accounts.map(({ handle, category, events }) => ({ handle, category, events })))}
          className={outlineButton}><Download size={13} />Export</button>
      </div>

      <div className="border-b border-[#232323] px-4">
        <Tabs value={tab} onChange={setTab} tabs={[
          { id: "list", label: `My List (${accounts.length})` }, { id: "top", label: "Top Tracked" }, { id: "posts", label: "Social Posts" },
        ]} />
      </div>

      {tab === "list" ? (
        <>
          <form className="flex flex-wrap gap-2 px-4 pt-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
            <input value={newHandle} onChange={(e) => { setNewHandle(e.target.value); setError(""); }}
              placeholder="@handle to track" aria-label="Handle to track" className={`${field} flex-1`} />
            <select value={newCategory} onChange={(e) => setNewCategory(e.target.value as Category)} aria-label="Category" className={`${field} !w-28`}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <button className={outlineButton}><Plus size={13} />Add Handle</button>
          </form>
          {error ? <p role="alert" className="px-4 pt-1 text-[11px] text-red-400">{error}</p> : null}
          <div className="flex flex-wrap items-center gap-2 px-4 py-2">
            <SearchBox value={query} onChange={setQuery} placeholder="Search handles" />
            {(["All", ...CATEGORIES] as const).map((c) => (
              <button key={c} aria-pressed={category === c} onClick={() => setCategory(c)} className={pill(category === c)}>{c}</button>
            ))}
            <IconButton label="Remove all handles" onClick={() => setConfirmClear(!confirmClear)}><Trash2 size={14} /></IconButton>
          </div>
          {confirmClear ? (
            <div className="flex items-center justify-end gap-2 px-4 pb-2 text-[11px] text-[#aaa]">
              Remove all {accounts.length} handles?
              <button onClick={() => { clearAccounts(); setConfirmClear(false); }} className="rounded-md bg-red-600 px-2 py-1 font-bold text-white">Remove</button>
              <button onClick={() => setConfirmClear(false)} className={pill(false)}>Cancel</button>
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-auto">
            {rows.map((a) => (
              <div key={a.id} className={`flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-l-2 border-b-[#181818] px-3 py-2 text-xs ${a.highlight ? "border-l-[#D4AF37] bg-[#D4AF37]/5" : "border-l-transparent"}`}>
                <IconButton label={a.pinned ? `Unpin @${a.handle}` : `Pin @${a.handle}`} active={a.pinned} onClick={() => updateAccount(a.id, { pinned: !a.pinned })}>
                  <Pin size={13} />
                </IconButton>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">@{a.handle}</div>
                  <div className="text-[10px] text-[#666]">{a.category}</div>
                </div>
                <div className="flex">
                  {EVENTS.map((event) => {
                    const Icon = EVENT_ICONS[event.id];
                    const on = a.events.includes(event.id);
                    return (
                      <button key={event.id} aria-pressed={on} aria-label={`${event.label} from @${a.handle}`}
                        title={event.id === "like" ? LIKES_NOTE : event.label} onClick={() => toggleEvent(a, event.id)}
                        className={`rounded-md p-1.5 ${on ? "text-[#F5C84C]" : "text-[#444] hover:text-white"}`}>
                        <Icon size={13} />
                      </button>
                    );
                  })}
                </div>
                <IconButton label={`Alert sound for @${a.handle}`} active={a.sound !== "None"} onClick={() => setSoundFor(a.id)}>
                  {a.sound === "None" ? <BellOff size={13} /> : <Bell size={13} />}
                </IconButton>
                <IconButton label={`Highlight @${a.handle}`} active={a.highlight} onClick={() => updateAccount(a.id, { highlight: !a.highlight })}>
                  <Highlighter size={13} />
                </IconButton>
                <IconButton label={`Remove @${a.handle}`} onClick={() => removeAccount(a.id)}><Trash2 size={13} /></IconButton>
              </div>
            ))}
            {!rows.length ? <Empty>{accounts.length ? "No handles match." : "No handles yet. Add or import one."}</Empty> : null}
          </div>
        </>
      ) : null}

      {tab === "top" ? (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-[#0b0b0b] text-[11px] text-[#777]">
              <tr>
                <th className="px-4 py-2 font-medium">Rank</th>
                <th className="px-2 py-2 font-medium">Handle</th>
                <th className="px-2 py-2 font-medium">Type</th>
                <th className="px-2 py-2 font-medium">Trackers</th>
                <th className="px-4 py-2"><span className="sr-only">Track</span></th>
              </tr>
            </thead>
            <tbody>
              {SAMPLE_TOP.map((top, i) => {
                const on = tracked.has(top.handle.toLowerCase());
                return (
                  <tr key={top.handle} className="border-t border-[#181818] hover:bg-[#101010]">
                    <td className="px-4 py-2.5 text-[#999]">{i + 1}</td>
                    <td className="px-2 py-2.5 font-semibold">@{top.handle}</td>
                    <td className="px-2 py-2.5 text-[#999]">{top.category}</td>
                    <td className="px-2 py-2.5 text-[#999]">{top.trackers}</td>
                    <td className="px-4 py-2 text-right">
                      <button disabled={on} onClick={() => addAccounts([makeAccount(top.handle, top.category)])}
                        className={on ? "px-3 py-1.5 text-xs text-[#666]" : pill(false)}>
                        {on ? "Tracked" : "Track"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === "posts" ? (
        <>
          <div className="flex flex-wrap gap-2 px-4 py-2">
            <button aria-pressed={postType === "all"} onClick={() => setPostType("all")} className={pill(postType === "all")}>All</button>
            {EVENTS.map((e) => (
              <button key={e.id} aria-pressed={postType === e.id} onClick={() => setPostType(e.id)} className={pill(postType === e.id)}>{e.label}</button>
            ))}
          </div>
          <div className="min-h-0 flex-1 overflow-auto border-t border-[#181818]">
            <PostList types={postType === "all" ? undefined : [postType]} />
          </div>
        </>
      ) : null}

      {importing ? (
        <ImportModal title="Import handles" onImport={importAccounts} onClose={() => setImporting(false)}
          hint="Paste a JSON array (handle, category, events) or one account per line: @handle, category (Big, Dev, Trader or Crypto)." />
      ) : null}
      {soundAccount ? (
        <SoundModal title={`Alerts for @${soundAccount.handle}`} onClose={() => setSoundFor(null)} choices={[
          { label: "Post sound", value: soundAccount.sound, onChange: (v) => updateAccount(soundAccount.id, { sound: v }) },
        ]} />
      ) : null}
    </section>
  );
}
