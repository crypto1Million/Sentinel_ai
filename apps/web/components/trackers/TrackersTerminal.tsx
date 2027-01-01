"use client";

import { useState } from "react";
import { Compass, Settings, Wallet } from "lucide-react";
import { FaXTwitter } from "react-icons/fa6";
import { PresetModal } from "@/components/arena/SettingsModals";
import { PLATFORM_FEE_PERCENT, useArenaStore } from "@/store/arenaStore";
import { useChainStore } from "@/store/chainStore";
import { useChainSync } from "./chainSync";
import { API_URL, useLiveStore, useTrackerPolling } from "./live";
import RecentPositions from "./RecentPositions";
import { Notice } from "./shared";
import SidePanel, { Panel } from "./SidePanel";
import SocialSide from "./SocialSide";
import WalletSide from "./WalletSide";

const PANELS: { id: Panel; label: string; icon: React.ReactNode }[] = [
  { id: "x", label: "X Social Tracker", icon: <FaXTwitter size={13} /> },
  { id: "j7", label: "J7 Tweet Tracker", icon: <span className="text-[11px] font-black leading-none">J7</span> },
  { id: "wallet", label: "Wallet Tracker", icon: <Wallet size={13} /> },
  { id: "trade", label: "Trading", icon: <Compass size={13} /> },
];

export default function TrackersTerminal() {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [editing, setEditing] = useState(false);
  // Fee presets are shared with Arena.
  const presets = useArenaStore((s) => s.presets);
  const active = useArenaStore((s) => s.activePreset.new);
  const choose = useArenaStore((s) => s.chooseAllPresets);
  const chain = useChainStore((s) => s.selectedChain);
  const fees = presets[active].buySide;
  const offline = useLiveStore((s) => s.offline);
  useTrackerPolling();
  useChainSync();

  return (
    <div className="-m-6 flex h-[calc(100vh-112px)] flex-col bg-[#070707] xl:h-[calc(100vh-64px)]">
      <h1 className="sr-only">Trackers</h1>
      <RecentPositions />
      {offline ? <Notice tone="error">Cannot reach the API at {API_URL}. Start it, then this page reconnects by itself.</Notice> : null}

      {/* Narrow screens stack the two sides and scroll; wide screens show them next to each other. */}
      <div className="grid min-h-0 flex-1 overflow-y-auto lg:grid-cols-2 lg:grid-rows-1 lg:overflow-hidden">
        <WalletSide />
        <SocialSide />
      </div>

      <footer className="flex flex-wrap items-center gap-2 border-t border-[#232323] bg-[#0b0b0b] px-4 py-2 text-[11px]">
        {presets.map((_, i) => (
          <button key={i} aria-pressed={active === i} onClick={() => choose(i)}
            className={`rounded-md border px-2.5 py-1 font-bold ${active === i ? "border-[#D4AF37] bg-[#D4AF37]/10 text-[#F5C84C]" : "border-[#292929] text-[#777]"}`}>
            P{i + 1}
          </button>
        ))}
        <button onClick={() => setEditing(true)} className="flex items-center gap-2 rounded-md border border-[#292929] px-2.5 py-1 text-[#bbb] hover:text-white">
          <Settings size={12} />
          Buy: slippage {fees.slippage || 0}% · priority {fees.priority || 0} · bribe {fees.bribe || 0} · platform {PLATFORM_FEE_PERCENT}%
        </button>

        <span className="mx-1 h-4 w-px bg-[#292929]" />

        {PANELS.map((p) => (
          <button key={p.id} title={p.label} aria-label={p.label} aria-pressed={panel === p.id}
            onClick={() => setPanel(panel === p.id ? null : p.id)}
            className={`flex h-7 min-w-7 items-center justify-center gap-1.5 rounded-md border px-2 ${panel === p.id ? "border-[#D4AF37] bg-[#D4AF37]/10 text-[#F5C84C]" : "border-[#292929] text-[#999] hover:text-white"}`}>
            {p.icon}
            <span className="hidden xl:inline">{p.label}</span>
          </button>
        ))}
      </footer>

      {panel ? <SidePanel panel={panel} onClose={() => setPanel(null)} /> : null}
      {editing ? <PresetModal initial={active} chain={chain} onClose={() => setEditing(false)} /> : null}
    </div>
  );
}
