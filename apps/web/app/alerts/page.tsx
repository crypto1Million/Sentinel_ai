"use client";

import { useRealtimeStore } from "@/store/realtimeStore";

export default function AlertsPage() {
  const alerts = useRealtimeStore((state) => state.alerts);
  return (
    <div className="space-y-4">
      <div><p className="terminal-label text-[#d8b34a]">Sentinel notifications</p><h1 className="mt-2 text-2xl font-semibold">Alerts</h1><p className="mt-1 text-sm text-[#858e9c]">Events delivered by the live SentinelAI gateway.</p></div>
      <section className="panel overflow-hidden">
        <div className="border-b border-[#252a32] px-4 py-3"><h2 className="text-sm font-semibold">Live alert stream</h2><p className="mt-1 text-[11px] text-[#77818e]">{alerts.length} alerts in this browser session</p></div>
        {alerts.length ? <div className="divide-y divide-[#222831]">{alerts.map((alert) => <article key={alert.event_id} className="px-4 py-4"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-semibold text-[#e3e7ed]">{alert.event_type}</p><p className="mt-1 text-[11px] text-[#a0a9b5]">{alert.entity_type}: {alert.entity_id}</p><p className="mt-2 break-words text-xs leading-5 text-[#838d9a]">{JSON.stringify(alert.payload)}</p></div><time className="shrink-0 text-[10px] text-[#697482]">{new Date(alert.observed_at).toLocaleTimeString()}</time></div></article>)}</div> : <div className="px-5 py-16 text-center"><p className="text-sm font-semibold text-[#dce1e8]">No live alerts received</p><p className="mt-2 text-xs text-[#77818e]">Alerts will appear here when alert.created events are published to the SentinelAI realtime stream.</p></div>}
      </section>
    </div>
  );
}