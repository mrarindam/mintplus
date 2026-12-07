"use client";

import { useState } from "react";
import {
  AlarmClock,
  AlertTriangle,
  Bell,
  Calendar,
  CalendarCheck2,
  CalendarPlus,
  Check,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Flame,
  Pencil,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import { buildGoogleCalendarUrl } from "@/lib/calendar";
import type { NftMintDTO } from "@/lib/types";
import {
  cn,
  formatCountdownParts,
  formatReadableDateTime,
  getMarketplaceMeta,
} from "@/lib/utils";

interface MintCardProps {
  mint: NftMintDTO;
  nowMs: number;
  timezone: string;
  googleConnected: boolean;
  externalAlertsConfigured: boolean;
  onEdit: (mint: NftMintDTO) => void;
  onDelete: (id: string) => Promise<void>;
  onMarkMinted: (mint: NftMintDTO) => Promise<void>;
  onSnooze: (
    mintId: string,
    minutes: number,
    mode?: "relative" | "before_mint"
  ) => Promise<void>;
  onSyncCalendar: (mintId: string) => Promise<void>;
  onOpenCalendarSetup: () => void;
  onTestAlert: (mintId: string) => Promise<void>;
}

const CHAIN_BADGE: Record<string, string> = {
  ETH: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
  SOL: "bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30",
  BASE: "bg-blue-500/15 text-blue-300 border-blue-500/30",
  POLYGON: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  ARB: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  BTC: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  MONAD: "bg-purple-500/15 text-purple-300 border-purple-500/30",
  ROBINHOOD: "bg-lime-500/15 text-lime-300 border-lime-500/30",
};

function deriveFallbackImage(mint: NftMintDTO): string | null {
  if (mint.imageUrl) return mint.imageUrl;
  try {
    const u = new URL(mint.url);
    if (u.hostname.toLowerCase().includes("opensea.io")) {
      const m = u.pathname.match(/^\/collection\/([^/?#]+)/i);
      if (m?.[1]) {
        return `https://opensea.io/collection/${encodeURIComponent(m[1])}/opengraph-image`;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

const STAGE_BADGE: Record<string, string> = {
  GTD: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  WL: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  FCFS: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  PUBLIC: "bg-slate-500/15 text-slate-300 border-slate-500/30",
};

export function MintCard({
  mint,
  nowMs,
  timezone,
  googleConnected,
  externalAlertsConfigured,
  onEdit,
  onDelete,
  onMarkMinted,
  onSnooze,
  onSyncCalendar,
  onOpenCalendarSetup,
  onTestAlert,
}: MintCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [openMenu, setOpenMenu] = useState<"snooze" | "calendar" | null>(null);
  const [customSnoozeMins, setCustomSnoozeMins] = useState("3");
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const diffMs = mint.mintAt - nowMs;
  const countdown = formatCountdownParts(diffMs);
  const market = getMarketplaceMeta(mint.marketplace);
  const resolvedImageUrl = deriveFallbackImage(mint);

  const isMinted = mint.status === "MINTED";
  const isLive = !isMinted && (mint.status === "LIVE" || diffMs <= 0);
  const isCritical = !isMinted && !isLive && diffMs <= 5 * 60_000;
  const isApproaching =
    !isMinted && !isLive && !isCritical && diffMs <= 30 * 60_000;

  const googleCalUrl = buildGoogleCalendarUrl(mint);
  const pad = (n: number) => String(n).padStart(2, "0");

  const nextPending = mint.reminders.find((r) => r.status === "PENDING");
  const visibleReminders = mint.reminders.filter(
    (r) => r.status !== "CANCELLED"
  );

  const handleSnoozeClick = async (
    minutes: number,
    mode: "relative" | "before_mint" = "relative"
  ) => {
    setBusyAction("snooze");
    try {
      await onSnooze(mint.id, minutes, mode);
      setOpenMenu(null);
    } finally {
      setBusyAction(null);
    }
  };

  const handleTest = async () => {
    setBusyAction("test");
    try {
      await onTestAlert(mint.id);
    } finally {
      setBusyAction(null);
    }
  };

  const initials = mint.title
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");

  return (
    <article
      className={cn(
        "group relative flex min-w-0 flex-col justify-between rounded-2xl border bg-[#0B0F1A]/90 p-5 backdrop-blur-xl transition-all duration-200",
        isMinted && "border-white/[0.06] opacity-75 hover:opacity-100",
        isLive && "border-emerald-400/45 shadow-lg shadow-emerald-950/40",
        isCritical && "animate-urgent-card border-rose-500/55 bg-[#130C18]/95",
        isApproaching && "border-amber-400/35 shadow-lg shadow-amber-950/25",
        !isMinted &&
          !isLive &&
          !isCritical &&
          !isApproaching &&
          "border-white/[0.08] hover:border-cyan-400/30 hover:shadow-xl hover:shadow-black/40"
      )}
    >
      {/* Top Header: Thumbnail + Title + Badges */}
      <div className="min-w-0">
        <div className="flex items-start gap-3.5">
          {/* Thumbnail */}
          <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-gradient-to-br from-slate-800 to-slate-950">
            {resolvedImageUrl && !imgFailed ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={resolvedImageUrl}
                alt={mint.title}
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div
                className="flex h-full w-full items-center justify-center font-display text-lg font-bold text-white"
                style={{
                  background: `linear-gradient(135deg, ${market.accent}44, rgba(15,23,42,0.95))`,
                }}
              >
                {initials || "NF"}
              </div>
            )}
            {isLive && (
              <span className="absolute right-1 top-1 flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-400" />
              </span>
            )}
          </div>

          {/* Info */}
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <h3 className="line-clamp-2 break-words font-display text-base font-bold leading-snug text-white">
                {mint.title}
              </h3>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={() => onEdit(mint)}
                  title="Edit mint & schedule"
                  className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onMarkMinted(mint)}
                  title={isMinted ? "Restore to active" : "Mark as Minted"}
                  className={cn(
                    "rounded-lg p-1.5 transition",
                    isMinted
                      ? "bg-emerald-500/20 text-emerald-300 hover:bg-emerald-500/30"
                      : "text-slate-400 hover:bg-emerald-500/15 hover:text-emerald-300"
                  )}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(mint.id)}
                  title="Delete mint"
                  className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Metadata Pills */}
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <span
                className={cn(
                  "rounded-md border px-2 py-0.5 text-[10px] font-semibold",
                  market.badgeClass
                )}
              >
                {market.label}
              </span>
              <span
                className={cn(
                  "rounded-md border px-2 py-0.5 text-[10px] font-semibold",
                  CHAIN_BADGE[mint.chain] || "bg-slate-500/15 text-slate-300 border-slate-500/30"
                )}
              >
                {mint.chain === "ROBINHOOD" ? "Robinhood" : mint.chain}
              </span>
              <span
                className={cn(
                  "rounded-md border px-2 py-0.5 text-[10px] font-semibold",
                  STAGE_BADGE[mint.mintStage] || STAGE_BADGE.PUBLIC
                )}
              >
                {mint.mintStage}
              </span>
              {mint.mintPrice && (
                <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-slate-200">
                  {mint.mintPrice}
                </span>
              )}
              {mint.googleEventId && (
                <span
                  title="Auto-synced to your phone Google Calendar with popup alerts"
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-400/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
                >
                  <CalendarCheck2 className="h-2.5 w-2.5" />
                  G-Cal Synced
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Countdown Display Panel — Stacked 2-Row Layout (Zero Overflow at Any Width) */}
        <div
          className={cn(
            "mt-4 overflow-hidden rounded-xl border px-4 py-3",
            isMinted
              ? "border-emerald-500/20 bg-emerald-500/5"
              : isLive
                ? "border-emerald-400/35 bg-emerald-500/10"
                : isCritical
                  ? "border-rose-500/40 bg-rose-500/10"
                  : isApproaching
                    ? "border-amber-400/30 bg-amber-500/10"
                    : "border-white/[0.07] bg-black/35"
          )}
        >
          {/* Row 1: Label + Exact Date/Time */}
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-slate-400">
              {isMinted
                ? "Status"
                : isLive
                  ? "Mint Window"
                  : isCritical
                    ? "Final Countdown!"
                    : "Starts In"}
            </p>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-medium text-slate-300">
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <Clock className="h-3 w-3 shrink-0 text-slate-400" />
                {formatReadableDateTime(mint.mintAt, timezone)}
              </span>
              <span className="whitespace-nowrap font-mono text-[10px] text-slate-500">
                ({new Date(mint.mintAt).toISOString().slice(11, 16)} UTC)
              </span>
            </div>
          </div>

          {/* Row 2: Full-Width Tabular Countdown Clock */}
          <div className="mt-1.5">
            {isMinted ? (
              <div className="flex items-center gap-1.5 font-display text-lg font-bold text-emerald-300">
                <Check className="h-5 w-5" />
                MINTED
              </div>
            ) : isLive ? (
              <div className="flex items-center gap-2 font-display text-xl font-bold text-emerald-300">
                <Flame className="h-5 w-5 animate-bounce text-emerald-400" />
                MINT LIVE NOW
              </div>
            ) : (
              <div
                className={cn(
                  "tabular-clock flex flex-wrap items-baseline gap-x-1 text-xl font-bold tracking-tight sm:text-2xl",
                  isCritical
                    ? "text-rose-300"
                    : isApproaching
                      ? "text-amber-200"
                      : "text-white"
                )}
              >
                {countdown.days > 0 && (
                  <>
                    <span>{countdown.days}d</span>
                    <span className="text-slate-500">:</span>
                  </>
                )}
                <span>{pad(countdown.hours)}h</span>
                <span className="text-slate-500">:</span>
                <span>{pad(countdown.minutes)}m</span>
                <span className="text-slate-500">:</span>
                <span
                  className={cn(isCritical ? "text-rose-400" : "text-cyan-300")}
                >
                  {pad(countdown.seconds)}s
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Notes */}
        {mint.notes && (
          <p className="mt-2.5 line-clamp-2 break-words text-xs text-slate-400">
            {mint.notes}
          </p>
        )}

        {/* Scheduled Reminders Strip */}
        <div className="mt-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="flex items-center gap-1.5 font-medium text-slate-400">
              <Bell className="h-3.5 w-3.5 text-cyan-400" />
              Alerts ({visibleReminders.length})
              {mint.finalStretchSnooze && (
                <span className="inline-flex items-center gap-0.5 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                  <Sparkles className="h-2.5 w-2.5" />
                  1m Final Snooze
                </span>
              )}
            </span>
            {nextPending && !isMinted && (
              <span className="font-mono text-[10px] text-cyan-300">
                Next:{" "}
                {formatCountdownParts(nextPending.triggerAt - nowMs).compact}
              </span>
            )}
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {visibleReminders.length === 0 ? (
              <span className="text-xs text-slate-500">
                No active alerts scheduled
              </span>
            ) : (
              visibleReminders.map((rem) => {
                const isSent = rem.status === "SENT";
                const isFailed = rem.status === "FAILED";
                return (
                  <span
                    key={rem.id}
                    title={
                      rem.errorMessage
                        ? `Error: ${rem.errorMessage}`
                        : `Triggers: ${formatReadableDateTime(rem.triggerAt, timezone)}`
                    }
                    className={cn(
                      "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium",
                      isSent &&
                        "border-emerald-500/25 bg-emerald-500/10 text-emerald-300 line-through decoration-emerald-400/60",
                      isFailed &&
                        "border-rose-500/35 bg-rose-500/15 text-rose-300",
                      !isSent &&
                        !isFailed &&
                        rem.isSnooze &&
                        "border-amber-400/35 bg-amber-500/15 text-amber-200",
                      !isSent &&
                        !isFailed &&
                        !rem.isSnooze &&
                        "border-white/10 bg-white/[0.04] text-slate-300"
                    )}
                  >
                    {isSent && <Check className="h-2.5 w-2.5" />}
                    {isFailed && <AlertTriangle className="h-2.5 w-2.5" />}
                    {!isSent && !isFailed && rem.isSnooze && (
                      <AlarmClock className="h-2.5 w-2.5" />
                    )}
                    {rem.label}
                  </span>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="relative mt-4 flex flex-wrap items-center gap-2 border-t border-white/[0.07] pt-3.5">
        <a
          href={mint.url}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(
            "inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition",
            isLive
              ? "bg-emerald-400 text-slate-950 shadow-md shadow-emerald-500/25 hover:bg-emerald-300"
              : "bg-white/10 text-white hover:bg-white/15"
          )}
        >
          {isLive ? "MINT NOW" : "Open Link"}
          <ExternalLink className="h-3.5 w-3.5" />
        </a>

        {/* Snooze Popover Button */}
        <div className="relative">
          <button
            type="button"
            disabled={busyAction === "snooze"}
            onClick={() =>
              setOpenMenu(openMenu === "snooze" ? null : "snooze")
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/20 disabled:opacity-50"
          >
            <AlarmClock className="h-3.5 w-3.5" />
            Snooze
          </button>

          {openMenu === "snooze" && (
            <div className="absolute bottom-11 right-0 z-30 w-60 rounded-xl border border-white/15 bg-[#0F1526] p-3 shadow-2xl">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                Quick Snooze Alert
              </p>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {[1, 2, 5].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleSnoozeClick(m, "relative")}
                    className="rounded-lg border border-amber-400/25 bg-amber-500/10 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
                  >
                    +{m}m
                  </button>
                ))}
              </div>
              {diffMs > 65_000 && (
                <button
                  type="button"
                  onClick={() => handleSnoozeClick(1, "before_mint")}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/15 py-1.5 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/25"
                >
                  <Flame className="h-3.5 w-3.5" />
                  Alert at Last 1 Min Left
                </button>
              )}
              <div className="mt-2 flex items-center gap-1.5">
                <input
                  type="number"
                  min={1}
                  max={120}
                  value={customSnoozeMins}
                  onChange={(e) => setCustomSnoozeMins(e.target.value)}
                  className="w-16 rounded-lg border border-white/15 bg-black/40 px-2 py-1 text-xs text-white outline-none focus:border-amber-400"
                />
                <button
                  type="button"
                  onClick={() => {
                    const n = Math.max(
                      1,
                      Math.min(120, Number(customSnoozeMins) || 1)
                    );
                    handleSnoozeClick(n, "relative");
                  }}
                  className="flex-1 rounded-lg bg-white/10 py-1 text-xs font-semibold text-white transition hover:bg-white/20"
                >
                  Snooze +min
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Google Calendar Dropdown */}
        <div className="relative">
          <button
            type="button"
            onClick={() =>
              setOpenMenu(openMenu === "calendar" ? null : "calendar")
            }
            title="Sync with Google Calendar / Phone Alarms"
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/25 bg-cyan-500/10 px-3 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
          >
            <Calendar className="h-3.5 w-3.5" />
            Calendar
          </button>

          {openMenu === "calendar" && (
            <div className="absolute bottom-11 right-0 z-30 w-64 rounded-xl border border-white/15 bg-[#0F1526] p-2 shadow-2xl">
              {googleConnected ? (
                <button
                  type="button"
                  disabled={busyAction === "gcal"}
                  onClick={async () => {
                    setBusyAction("gcal");
                    try {
                      await onSyncCalendar(mint.id);
                      setOpenMenu(null);
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className="mb-1 flex w-full items-center gap-2 rounded-lg bg-emerald-500/15 px-2.5 py-2 text-left text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
                >
                  <RefreshCw
                    className={cn(
                      "h-4 w-4 shrink-0 text-emerald-300",
                      busyAction === "gcal" && "animate-spin"
                    )}
                  />
                  <div>
                    <p className="font-semibold">
                      {mint.googleEventId
                        ? "Refresh Phone Popups"
                        : "Push to Google Calendar"}
                    </p>
                    <p className="text-[10px] text-emerald-200/75">
                      Auto-sets up to 5 phone alerts
                    </p>
                  </div>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setOpenMenu(null);
                    onOpenCalendarSetup();
                  }}
                  className="mb-1 flex w-full items-center gap-2 rounded-lg bg-emerald-500/15 px-2.5 py-2 text-left text-xs font-medium text-emerald-200 transition hover:bg-emerald-500/25"
                >
                  <CalendarCheck2 className="h-4 w-4 shrink-0 text-emerald-300" />
                  <div>
                    <p className="font-semibold">Connect Auto Phone Alerts</p>
                    <p className="text-[10px] text-emerald-200/75">
                      1-click Google Calendar sync
                    </p>
                  </div>
                </button>
              )}

              <a
                href={googleCalUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpenMenu(null)}
                className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-100 transition hover:bg-white/10"
              >
                <CalendarPlus className="h-4 w-4 text-emerald-400" />
                <div>
                  <p className="font-semibold">Add via Google Link (1-Click)</p>
                  <p className="text-[10px] text-slate-400">
                    Opens in phone/web Calendar
                  </p>
                </div>
              </a>
              <a
                href={`/api/mints/${mint.id}/ics`}
                onClick={() => setOpenMenu(null)}
                className="mt-1 flex items-center gap-2 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-100 transition hover:bg-white/10"
              >
                <Download className="h-4 w-4 text-cyan-400" />
                <div>
                  <p className="font-semibold">Download .ics (All Alarms)</p>
                  <p className="text-[10px] text-slate-400">
                    Embeds 10m / 5m / 1m phone alerts
                  </p>
                </div>
              </a>
            </div>
          )}
        </div>

        {/* Optional Test Ping (only shown if WhatsApp/Telegram env is configured) */}
        {externalAlertsConfigured && (
          <button
            type="button"
            disabled={busyAction === "test"}
            onClick={handleTest}
            title="Send test alert ping now"
            className="inline-flex items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-300 transition hover:border-emerald-400/40 hover:bg-emerald-500/15 hover:text-emerald-300 disabled:opacity-50"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    </article>
  );
}
