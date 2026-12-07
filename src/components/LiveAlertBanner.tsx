"use client";

import { AlarmClock, ExternalLink, Flame, X } from "lucide-react";
import type { NftMintDTO } from "@/lib/types";

export interface ActiveAlertItem {
  id: string;
  mintId: string;
  mintTitle: string;
  mintUrl: string;
  label: string;
  mintAt: number;
  whatsappStatus?: string;
}

interface LiveAlertBannerProps {
  alerts: ActiveAlertItem[];
  onSnooze: (mintId: string, minutes: number, mode?: "relative" | "before_mint") => Promise<void>;
  onDismiss: (id: string) => void;
  snoozeTargetMint?: NftMintDTO | null;
  onCloseSnoozeTarget?: () => void;
}

export function LiveAlertBanner({
  alerts,
  onSnooze,
  onDismiss,
  snoozeTargetMint,
  onCloseSnoozeTarget,
}: LiveAlertBannerProps) {
  if (alerts.length === 0 && !snoozeTargetMint) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex w-[calc(100vw-2.5rem)] max-w-md flex-col gap-3">
      {snoozeTargetMint && (
        <div className="rounded-2xl border border-amber-400/40 bg-[#101524]/95 p-4 shadow-2xl shadow-amber-950/50 backdrop-blur-xl">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300">
                <AlarmClock className="h-5 w-5" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Quick Snooze Requested
                </p>
                <h4 className="font-display text-sm font-semibold text-white">
                  {snoozeTargetMint.title}
                </h4>
              </div>
            </div>
            <button
              type="button"
              onClick={onCloseSnoozeTarget}
              className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
              aria-label="Close snooze panel"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {[1, 2, 5, 10].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={async () => {
                  await onSnooze(snoozeTargetMint.id, mins, "relative");
                  onCloseSnoozeTarget?.();
                }}
                className="rounded-lg border border-amber-400/30 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/30"
              >
                Snooze +{mins}m
              </button>
            ))}
            <button
              type="button"
              onClick={async () => {
                await onSnooze(snoozeTargetMint.id, 1, "before_mint");
                onCloseSnoozeTarget?.();
              }}
              className="rounded-lg border border-rose-400/30 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/30"
            >
              Ping at 1m Left
            </button>
          </div>
        </div>
      )}

      {alerts.map((alert) => (
        <div
          key={alert.id}
          className="animate-urgent-card rounded-2xl border border-rose-500/50 bg-[#120D1A]/95 p-4 backdrop-blur-xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/20 text-rose-400">
                <Flame className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full bg-rose-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-300">
                    {alert.label}
                  </span>
                  {alert.whatsappStatus === "SUCCESS" && (
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      WhatsApp Sent
                    </span>
                  )}
                </div>
                <h4 className="mt-1 font-display text-base font-bold text-white">
                  {alert.mintTitle}
                </h4>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(alert.id)}
              className="rounded-lg p-1 text-slate-400 transition hover:bg-white/10 hover:text-white"
              aria-label="Dismiss alert"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <a
              href={alert.mintUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-emerald-400"
            >
              Open Mint Link
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
            <button
              type="button"
              onClick={async () => {
                await onSnooze(alert.mintId, 1, "relative");
                onDismiss(alert.id);
              }}
              className="rounded-lg border border-amber-400/30 bg-amber-500/15 px-2.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
            >
              Snooze +1m
            </button>
            <button
              type="button"
              onClick={async () => {
                await onSnooze(alert.mintId, 5, "relative");
                onDismiss(alert.id);
              }}
              className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
            >
              +5m
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
