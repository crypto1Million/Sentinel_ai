"use client";

import { ReactNode, useEffect } from "react";
import { X } from "lucide-react";

export default function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-3" onClick={onClose}>
      <div role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()} className="flex max-h-[90vh] w-full max-w-[540px] flex-col rounded-2xl border border-[#2e2a1c] bg-[#0d0d0d] shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#232323] px-5 py-3">
          <h2 className="text-sm font-semibold text-white">{title}</h2>
          <button onClick={onClose} aria-label="Close" className="rounded-md p-1 text-[#8b8b8b] hover:text-white"><X size={16} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? <div className="flex justify-end gap-2 border-t border-[#232323] px-5 py-3">{footer}</div> : null}
      </div>
    </div>
  );
}

export const pill = (on: boolean) =>
  `rounded-lg border px-3 py-1.5 text-xs transition ${on ? "border-[#D4AF37] bg-[#D4AF37]/10 text-[#F5C84C]" : "border-[#292929] text-[#9a9a9a] hover:text-white"}`;
export const field = "w-full min-w-0 rounded-md border border-[#292929] bg-[#090909] px-2.5 py-1.5 text-xs text-white outline-none focus:border-[#D4AF37]";
