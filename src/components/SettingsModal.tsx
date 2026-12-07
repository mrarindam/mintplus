"use client";

import { useState } from "react";
import {
  Bell,
  Calendar,
  CalendarCheck2,
  Link2Off,
  Loader2,
  RefreshCw,
  Settings,
  Volume2,
  X,
} from "lucide-react";
import type { SettingsDTO } from "@/lib/types";
import { cn, formatOffsetLabel } from "@/lib/utils";
import { playMintAlarmSound } from "@/lib/sound";

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: "calendar" | "defaults";
  onClose: () => void;
  settings: SettingsDTO;
  onUpdated: (next: SettingsDTO) => void;
  onRefreshAll: () => void;
}

const DEFAULT_PRESETS = [1440, 240, 60, 30, 15, 10, 5, 2, 1, 0];
const TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "Asia/Dhaka",
  "Asia/Dubai",
  "Asia/Singapore",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
];

export function SettingsModal({
  isOpen,
  initialTab = "calendar",
  onClose,
  settings,
  onUpdated,
  onRefreshAll,
}: SettingsModalProps) {
  const [tab, setTab] = useState<"calendar" | "defaults">(initialTab);
  const [googleCalendarAutoSync, setGoogleCalendarAutoSync] = useState(
    settings.googleCalendarAutoSync
  );
  const [webSoundEnabled, setWebSoundEnabled] = useState(
    settings.webSoundEnabled
  );
  const [defaultOffsets, setDefaultOffsets] = useState<number[]>(
    settings.defaultOffsets
  );
  const [defaultFinalStretch, setDefaultFinalStretch] = useState(
    settings.defaultFinalStretch
  );
  const [timezone, setTimezone] = useState(settings.timezone);

  const [saving, setSaving] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [disconnectingGcal, setDisconnectingGcal] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  if (!isOpen) return null;

  async function handleSave() {
    setSaving(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          googleCalendarAutoSync,
          webSoundEnabled,
          defaultOffsets,
          defaultFinalStretch,
          timezone,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Failed to save" });
        return;
      }
      onUpdated(data.settings);
      setFeedback({ type: "ok", text: "Settings saved!" });
    } catch {
      setFeedback({ type: "err", text: "Network error while saving settings." });
    } finally {
      setSaving(false);
    }
  }

  async function handleSyncAllGoogle() {
    setSyncingAll(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/google/sync-all", { method: "POST" });
      const data = await res.json();
      onRefreshAll();
      if (res.ok && data.ok) {
        setFeedback({
          type: "ok",
          text:
            data.total === 0
              ? "No active mints to sync yet — add an NFT mint and it will auto-sync!"
              : `Synced ${data.synced}/${data.total} active mints to Google Calendar with phone popups!`,
        });
      } else {
        setFeedback({
          type: "err",
          text:
            data.errors?.[0] ||
            data.error ||
            "Sync failed. Try reconnecting Google Calendar.",
        });
      }
    } catch {
      setFeedback({ type: "err", text: "Network error syncing Google Calendar." });
    } finally {
      setSyncingAll(false);
    }
  }

  async function handleDisconnectGoogle() {
    setDisconnectingGcal(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/google/disconnect", { method: "POST" });
      if (res.ok) {
        onUpdated({
          ...settings,
          googleConnected: false,
          googleEmail: "",
        });
        setFeedback({ type: "ok", text: "Google Calendar disconnected." });
      }
    } finally {
      setDisconnectingGcal(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        className="relative flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl border border-white/12 bg-[#0B101D] shadow-2xl"
      >
        {/* Sticky Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Sync &amp; Alert Settings
              </h2>
              <p className="text-xs text-slate-400">
                Google Calendar phone alerts &amp; default reminder preferences
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-xl p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {/* Clean 2-Tab Navigation */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/10 bg-black/40 p-1.5">
            <button
              type="button"
              onClick={() => {
                setTab("calendar");
                setFeedback(null);
              }}
              className={cn(
                "flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition",
                tab === "calendar"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:bg-white/5 hover:text-white"
              )}
            >
              <Calendar className="h-3.5 w-3.5 shrink-0" />
              <span>Google Calendar</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("defaults");
                setFeedback(null);
              }}
              className={cn(
                "flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition",
                tab === "defaults"
                  ? "bg-emerald-500 text-slate-950"
                  : "text-slate-400 hover:bg-white/5 hover:text-white"
              )}
            >
              <Bell className="h-3.5 w-3.5 shrink-0" />
              <span>Defaults</span>
            </button>
          </div>

          {/* TAB 1: GOOGLE CALENDAR CONNECTION ONLY */}
          {tab === "calendar" && (
            <div className="mt-5 space-y-4">
              {settings.googleConnected ? (
                <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                        <CalendarCheck2 className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                          Google Calendar Connected
                        </p>
                        <p className="truncate text-xs text-slate-200">
                          Account:{" "}
                          <strong className="font-mono">
                            {settings.googleEmail || "Connected Google Account"}
                          </strong>
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={syncingAll}
                        onClick={handleSyncAllGoogle}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50"
                      >
                        {syncingAll ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                        Sync All Mints Now
                      </button>
                      <button
                        type="button"
                        disabled={disconnectingGcal}
                        onClick={handleDisconnectGoogle}
                        className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20 disabled:opacity-50"
                      >
                        <Link2Off className="h-3.5 w-3.5" />
                        Disconnect
                      </button>
                    </div>
                  </div>

                  <p className="mt-3 rounded-xl bg-black/30 px-3 py-2 text-[11px] leading-relaxed text-emerald-100/90">
                    Every NFT mint you save or snooze automatically pushes to your phone&apos;s Google Calendar with{" "}
                    <strong>up to 5 rapid popup alarms</strong> (e.g.{" "}
                    <code>30m → 10m → 5m → 1m → LIVE</code>) — works 24/7 even when your PC is off.
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-cyan-500/25 bg-cyan-500/[0.06] p-5 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-400/30">
                    <Calendar className="h-6 w-6" />
                  </div>
                  <h3 className="mt-3 font-display text-base font-bold text-white">
                    Connect Your Google Calendar
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-400">
                    Link your Google Account once to receive instant multi-popup phone notifications (30m, 10m, 5m, 1m &amp; MINT LIVE) and 1-tap Snooze alerts.
                  </p>

                  {settings.googleConfigured ? (
                    <a
                      href="/api/google/auth"
                      className="mt-4 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110"
                    >
                      <CalendarCheck2 className="h-4 w-4" />
                      Connect Google Calendar
                    </a>
                  ) : (
                    <p className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
                      Set <code>GOOGLE_CLIENT_ID</code> &amp;{" "}
                      <code>GOOGLE_CLIENT_SECRET</code> in your{" "}
                      <code>.env.local</code> or Vercel Environment Variables (see{" "}
                      <code>README.md</code>).
                    </p>
                  )}
                </div>
              )}

              {/* Auto-Sync Toggle */}
              <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-white/10 bg-black/30 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-white">
                    Auto-Push Mints &amp; Snoozes to Phone Calendar
                  </p>
                  <p className="text-xs text-slate-400">
                    Instantly creates up to 5 phone popup alerts on save
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={googleCalendarAutoSync}
                  onChange={(e) => setGoogleCalendarAutoSync(e.target.checked)}
                  className="h-5 w-5 shrink-0 accent-emerald-500"
                />
              </label>

              {settings.googleConnected && settings.googleConfigured && (
                <div>
                  <a
                    href="/api/google/auth"
                    className="inline-flex items-center gap-2 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-4 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20"
                  >
                    <CalendarCheck2 className="h-4 w-4" />
                    Reconnect Google Calendar
                  </a>
                </div>
              )}
            </div>
          )}

          {/* TAB 2: CLEAN DEFAULTS ONLY */}
          {tab === "defaults" && (
            <div className="mt-5 space-y-4">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Display Timezone
                  </label>
                  <select
                    value={timezone}
                    onChange={(e) => setTimezone(e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0D1322] px-3 py-2.5 text-sm text-white outline-none focus:border-emerald-400"
                  >
                    {TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-end gap-2">
                  <label className="flex flex-1 cursor-pointer items-center justify-between rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5">
                    <span className="text-xs font-semibold text-white">
                      Dashboard Alarm Sound
                    </span>
                    <input
                      type="checkbox"
                      checked={webSoundEnabled}
                      onChange={(e) => setWebSoundEnabled(e.target.checked)}
                      className="h-4 w-4 accent-emerald-500"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => playMintAlarmSound(true)}
                    title="Test alarm sound"
                    className="rounded-xl border border-white/12 bg-white/10 p-2.5 text-cyan-300 hover:bg-white/15"
                  >
                    <Volume2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
                <p className="text-xs font-semibold text-slate-300">
                  Default Pre-Mint Reminders (top 5 closest sync as phone popups)
                </p>
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {DEFAULT_PRESETS.map((m) => {
                    const selected = defaultOffsets.includes(m);
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() =>
                          setDefaultOffsets((prev) =>
                            prev.includes(m)
                              ? prev.filter((x) => x !== m)
                              : [...prev, m].sort((a, b) => b - a)
                          )
                        }
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs font-semibold transition",
                          selected
                            ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                            : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                        )}
                      >
                        {formatOffsetLabel(m)}
                      </button>
                    );
                  })}
                </div>

                <label className="mt-3.5 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={defaultFinalStretch}
                    onChange={(e) => setDefaultFinalStretch(e.target.checked)}
                    className="h-4 w-4 accent-amber-400"
                  />
                  Enable{" "}
                  <strong>Final-Minute Snooze Mode (5m → 2m → 1m → LIVE)</strong>{" "}
                  by default
                </label>
              </div>
            </div>
          )}

          {feedback && (
            <div
              className={cn(
                "mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-medium",
                feedback.type === "ok"
                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-200"
                  : "border-rose-500/35 bg-rose-500/15 text-rose-200"
              )}
            >
              {feedback.text}
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-white/[0.08] bg-[#0B101D] px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            Close
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSave}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
}
