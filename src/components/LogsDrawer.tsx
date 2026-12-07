"use client";

import {
  CheckCircle2,
  History,
  MessageCircle,
  Send,
  Trash2,
  X,
  XCircle,
  AlertCircle,
  Bell,
} from "lucide-react";
import type { NotificationLogDTO } from "@/lib/types";
import { cn, formatReadableDateTime } from "@/lib/utils";

interface LogsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  logs: NotificationLogDTO[];
  timezone: string;
  onClear: () => Promise<void>;
}

export function LogsDrawer({
  isOpen,
  onClose,
  logs,
  timezone,
  onClear,
}: LogsDrawerProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/70 backdrop-blur-sm">
      <div className="flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#0A0F1C] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <History className="h-5 w-5 text-cyan-400" />
            <div>
              <h2 className="font-display text-base font-bold text-white">
                Reminder Delivery Log
              </h2>
              <p className="text-[11px] text-slate-400">
                Real-time history of WhatsApp, Telegram & Web alerts
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {logs.length > 0 && (
              <button
                type="button"
                onClick={onClear}
                title="Clear all logs"
                className="rounded-lg p-2 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {logs.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 py-16 text-center">
              <Bell className="h-8 w-8 text-slate-600" />
              <p className="mt-3 text-sm font-medium text-slate-300">
                No reminders fired yet
              </p>
              <p className="mt-1 max-w-xs text-xs text-slate-500">
                When your scheduled alerts trigger (or when you send a Test WhatsApp ping), every delivery attempt appears here.
              </p>
            </div>
          ) : (
            logs.map((log) => {
              const ok = log.status === "SUCCESS";
              const skipped = log.status === "SKIPPED";
              return (
                <div
                  key={log.id}
                  className="rounded-xl border border-white/[0.08] bg-black/35 p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {log.channel === "whatsapp" ? (
                        <MessageCircle className="h-3.5 w-3.5 text-emerald-400" />
                      ) : log.channel === "telegram" ? (
                        <Send className="h-3.5 w-3.5 text-sky-400" />
                      ) : (
                        <Bell className="h-3.5 w-3.5 text-cyan-400" />
                      )}
                      <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                        {log.channel}
                      </span>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold",
                          ok && "bg-emerald-500/15 text-emerald-300",
                          skipped && "bg-amber-500/15 text-amber-300",
                          !ok && !skipped && "bg-rose-500/15 text-rose-300"
                        )}
                      >
                        {ok ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : skipped ? (
                          <AlertCircle className="h-3 w-3" />
                        ) : (
                          <XCircle className="h-3 w-3" />
                        )}
                        {log.status}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-slate-500">
                      {formatReadableDateTime(log.createdAt, timezone)}
                    </span>
                  </div>

                  <p className="mt-2 whitespace-pre-wrap rounded-lg bg-white/[0.03] p-2.5 font-mono text-[11px] leading-relaxed text-slate-300">
                    {log.message}
                  </p>

                  {log.responseDetail && (
                    <p
                      className={cn(
                        "mt-2 text-[11px]",
                        ok
                          ? "text-emerald-300/80"
                          : skipped
                            ? "text-amber-300/90"
                            : "text-rose-300"
                      )}
                    >
                      {log.responseDetail}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
