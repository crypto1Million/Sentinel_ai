"use client";

import Link from "next/link";
import { Bot, ChefHat, Copy, Crosshair, Globe, Search, Send, AtSign, User, Users, Zap } from "lucide-react";
import { useArenaStore } from "@/store/arenaStore";
import { ArenaToken, metric, text } from "./types";

function money(v?: number, rounded = false) {
  if (v === undefined) return "—";
  const d = rounded ? 0 : 2;
  if (v >= 1e9) return `$${(v / 1e9).toFixed(d)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(d)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(d)}K`;
  return `$${v.toFixed(0)}`;
}

function age(createdAt?: number) {
  if (!createdAt) return "—";
  const s = Math.max(0, Math.floor((Date.now() - createdAt) / 1000));
  return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`;
}

const safeUrl = (u?: string) => (u && /^https?:\/\//i.test(u) ? u : undefined);

export default function TokenCard({ token: t, buy }: { token: ArenaToken; buy: string }) {
  const d = useArenaStore((s) => s.display);
  const href = `/token/${encodeURIComponent(t.mint)}?chain=${t.chain}`;
  const curve = metric(t, "bondingCurve");
  const rounded = d.marketCap === "Rounded";
  const icon = { Small: 10, Default: 12, Large: 15, XL: 18 }[d.socialsSize] ?? 12;
  const big = d.metricsSize === "Large" ? "text-sm" : "text-[11px]";
  const round = d.imageShape === "Circle" ? "rounded-full" : "rounded-lg";
  const tweet = text(t.raw, "tweet_text");
  const socials = [
    [AtSign, safeUrl(text(t.raw, "twitter", "twitter_url", "x_url")), "X"],
    [Globe, safeUrl(text(t.raw, "website")), "Website"],
    [Send, safeUrl(text(t.raw, "telegram")), "Telegram"],
  ] as const;
  const audit = [[User, "devHolding", "Dev"], [ChefHat, "devMigrations", "Dev migrations"], [Crosshair, "snipers", "Snipers"], [Bot, "insiders", "Insiders"], [Users, "bundlers", "Bundlers"], [Users, "top10", "Top 10"]] as const;

  return (
    <article className="border-b border-[#202020] px-3 py-3 hover:bg-[#111]">
      <div className="flex gap-3">
        <div className="w-[68px] shrink-0 text-center">
          <div title={d.bondingHover === "Show" && curve !== undefined ? `Bonding ${curve.toFixed(1)}%` : undefined}
            className={`${round} p-[2px]`}
            style={{ background: d.progress === "Ring" && curve !== undefined ? `conic-gradient(#F5C84C ${curve}%, #2a2a2a 0)` : "#2a2a2a" }}>
            <Link href={href} className={`${round} flex h-16 w-16 items-center justify-center overflow-hidden bg-[#161616] text-sm font-bold text-[#F5C84C]`}>
              {t.image ? <img src={t.image} alt="" className="h-full w-full object-cover" /> : t.symbol.slice(0, 2).toUpperCase()}
            </Link>
          </div>
          {d.progress === "Bar" && curve !== undefined ? <div className="mt-1 h-1 bg-[#2a2a2a]"><div className="h-1 bg-[#F5C84C]" style={{ width: `${Math.min(curve, 100)}%` }} /></div> : null}
          <button title="Copy contract address" onClick={() => navigator.clipboard?.writeText(t.mint)} className="mt-1 text-[9px] text-[#666] hover:text-white">{t.mint.slice(0, 4)}…{t.mint.slice(-4)}</button>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <Link href={href} className="min-w-0 truncate text-sm font-semibold text-white hover:text-[#F5C84C]">
              {t.symbol} <span className="font-normal text-[#808080]">{t.name}</span> <Copy size={10} className="inline" />
            </Link>
            <div className={`shrink-0 whitespace-nowrap text-right font-semibold ${big} ${d.volume === "Beneath" ? "flex flex-col-reverse" : "flex gap-2"}`}>
              <span><i className="mr-0.5 text-[9px] not-italic text-[#666]">V</i>{money(metric(t, "volume"))}</span>
              <span className="text-[#F5C84C]"><i className="mr-0.5 text-[9px] not-italic text-[#666]">MC</i>{money(metric(t, "marketCap"), rounded)}</span>
            </div>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[#8b8b8b]">
            <span className="text-emerald-400">{age(t.createdAt)}</span>
            {socials.map(([Icon, url, label]) => (url ? <a key={label} href={url} target="_blank" rel="noreferrer" aria-label={label} className="hover:text-white"><Icon size={icon} /></a> : null))}
            <a href={`https://x.com/search?q=${encodeURIComponent(t.mint)}`} target="_blank" rel="noreferrer" aria-label="Search on X" className="hover:text-white"><Search size={icon} /></a>
            <span title="Holders"><Users size={10} className="mr-0.5 inline" />{metric(t, "holders") ?? "—"}</span>
            <span title="Fees paid">F {metric(t, "fees") ?? "—"}</span>
            <span title="Transactions">TX {metric(t, "txns") ?? "—"}</span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2 text-[10px]">
              {audit.map(([Icon, id, label]) => {
                const v = metric(t, id);
                const percent = id !== "devMigrations";
                return (
                  <span key={id} title={label} className={v === undefined ? "text-[#555]" : percent && v >= 20 ? "text-rose-400" : "text-emerald-400"}>
                    <Icon size={10} className="mr-0.5 inline" />{v === undefined ? "—" : percent ? `${v.toFixed(0)}%` : v}
                  </span>
                );
              })}
            </div>
            <Link href={href} title="Opens the token page. Quick buy is not connected yet." className="shrink-0 rounded-full bg-[#F5C84C] px-3 py-1 text-[10px] font-bold text-black"><Zap size={10} className="inline" /> {buy || "0"} {t.chain === "solana" ? "SOL" : ""}</Link>
          </div>
        </div>
      </div>
      {tweet ? <p className="mt-2 rounded-lg border border-[#242424] bg-[#0f0f0f] px-3 py-2 text-[11px] text-[#bbb]"><AtSign size={10} className="mr-1 inline" />{tweet}</p> : null}
    </article>
  );
}
