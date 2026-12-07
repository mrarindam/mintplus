"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Calendar,
  CalendarCheck2,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Link2Off,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import type { SettingsDTO } from "@/lib/types";
import { cn, formatOffsetLabel } from "@/lib/utils";
import { playMintAlarmSound } from "@/lib/sound";

interface SettingsModalProps {
  isOpen: boolean;
  initialTab?: "calendar" | "whatsapp" | "cron" | "defaults";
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
  const [tab, setTab] = useState<"calendar" | "whatsapp" | "cron" | "defaults">(
    initialTab
  );

  // Google Calendar OAuth state
  const [googleClientId, setGoogleClientId] = useState(settings.googleClientId);
  const [googleClientSecret, setGoogleClientSecret] = useState("");
  const [googleCalendarAutoSync, setGoogleCalendarAutoSync] = useState(
    settings.googleCalendarAutoSync
  );
  const [connectingGcal, setConnectingGcal] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [disconnectingGcal, setDisconnectingGcal] = useState(false);

  // WhatsApp & Telegram state
  const [whatsappEnabled, setWhatsappEnabled] = useState(
    settings.whatsappEnabled
  );
  const [whatsappPhone, setWhatsappPhone] = useState(settings.whatsappPhone);
  const [callmebotApiKey, setCallmebotApiKey] = useState(
    settings.callmebotApiKey
  );

  const [telegramEnabled, setTelegramEnabled] = useState(
    settings.telegramEnabled
  );
  const [telegramBotToken, setTelegramBotToken] = useState(
    settings.telegramBotToken
  );
  const [telegramChatId, setTelegramChatId] = useState(settings.telegramChatId);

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
  const [testingWa, setTestingWa] = useState(false);
  const [testingTg, setTestingTg] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTab(initialTab);
    setGoogleClientId(settings.googleClientId);
    setGoogleClientSecret("");
    setGoogleCalendarAutoSync(settings.googleCalendarAutoSync);
    setWhatsappEnabled(settings.whatsappEnabled);
    setWhatsappPhone(settings.whatsappPhone);
    setCallmebotApiKey(settings.callmebotApiKey);
    setTelegramEnabled(settings.telegramEnabled);
    setTelegramBotToken(settings.telegramBotToken);
    setTelegramChatId(settings.telegramChatId);
    setWebSoundEnabled(settings.webSoundEnabled);
    setDefaultOffsets(settings.defaultOffsets);
    setDefaultFinalStretch(settings.defaultFinalStretch);
    setTimezone(settings.timezone);
    setFeedback(null);
  }, [isOpen, initialTab, settings]);

  if (!isOpen) return null;

  const origin =
    typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:3005";
  const googleRedirectUri = `${origin}/api/google/callback`;
  const calendarFeedUrl = `${origin}/api/calendar/${settings.calendarFeedToken}.ics`;
  const cronUrl = `${origin}/api/cron/dispatch?secret=YOUR_CRON_SECRET`;
  const activationPhrase = "I allow callmebot to send me messages";

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  }

  async function handleSave(extra?: {
    regenerateCalendarToken?: boolean;
    silent?: boolean;
  }): Promise<boolean> {
    setSaving(true);
    if (!extra?.silent) setFeedback(null);
    try {
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          googleClientId,
          googleClientSecret: googleClientSecret.trim() || undefined,
          googleCalendarAutoSync,
          whatsappEnabled,
          whatsappPhone,
          callmebotApiKey,
          telegramEnabled,
          telegramBotToken,
          telegramChatId,
          webSoundEnabled,
          defaultOffsets,
          defaultFinalStretch,
          timezone,
          regenerateCalendarToken: extra?.regenerateCalendarToken,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Failed to save" });
        return false;
      }
      onUpdated(data.settings);
      setGoogleClientSecret("");
      if (!extra?.silent) {
        setFeedback({ type: "ok", text: "Settings saved successfully!" });
      }
      return true;
    } catch {
      setFeedback({ type: "err", text: "Network error while saving settings." });
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveAndConnectGoogle() {
    setFeedback(null);
    const hasId = Boolean(googleClientId.trim());
    const hasSecret = Boolean(
      googleClientSecret.trim() || settings.googleClientSecretConfigured
    );
    if (!hasId || !hasSecret) {
      setFeedback({
        type: "err",
        text: "Paste your free Google Client ID and Client Secret first (2-min setup above).",
      });
      return;
    }
    setConnectingGcal(true);
    const saved = await handleSave({ silent: true });
    if (saved) {
      window.location.href = "/api/google/auth";
    } else {
      setConnectingGcal(false);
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
              ? "No active mints to sync right now — add an NFT mint and it will auto-sync!"
              : `Synced ${data.synced}/${data.total} active mints to your Google Calendar with phone popups!`,
        });
      } else {
        setFeedback({
          type: "err",
          text:
            data.errors?.[0] ||
            data.error ||
            "Some mints could not sync. Try reconnecting Google Calendar.",
        });
      }
    } catch {
      setFeedback({ type: "err", text: "Network error syncing to Google Calendar." });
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
        setFeedback({
          type: "ok",
          text: "Google Calendar disconnected.",
        });
      }
    } finally {
      setDisconnectingGcal(false);
    }
  }

  async function handleTestWhatsApp() {
    setTestingWa(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/settings/test-whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ whatsappPhone, callmebotApiKey }),
      });
      const data = await res.json();
      onRefreshAll();
      if (res.ok && data.ok) {
        setFeedback({
          type: "ok",
          text: `WhatsApp test sent! Check your WhatsApp. (${data.detail})`,
        });
      } else {
        setFeedback({
          type: "err",
          text: data.detail || "Could not send WhatsApp test message.",
        });
      }
    } catch {
      setFeedback({ type: "err", text: "Network error sending test WhatsApp." });
    } finally {
      setTestingWa(false);
    }
  }

  async function handleTestTelegram() {
    setTestingTg(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/settings/test-telegram", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ telegramBotToken, telegramChatId }),
      });
      const data = await res.json();
      onRefreshAll();
      if (res.ok && data.ok) {
        setFeedback({ type: "ok", text: "Telegram test alert sent!" });
      } else {
        setFeedback({
          type: "err",
          text: data.detail || "Telegram test failed.",
        });
      }
    } catch {
      setFeedback({ type: "err", text: "Network error sending Telegram test." });
    } finally {
      setTestingTg(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div
        role="dialog"
        aria-modal="true"
        className="relative flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/12 bg-[#0B101D] shadow-2xl"
      >
        {/* Sticky Header */}
        <div className="flex shrink-0 items-center justify-between border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30">
              <Settings className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                100% Free Phone Notification &amp; Sync Setup
              </h2>
              <p className="text-xs text-slate-400">
                Zero subscription, zero credit card — Instant Google Calendar Popups + Optional WhatsApp
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          {/* Navigation Tabs */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-white/10 bg-black/40 p-1.5 sm:grid-cols-4">
            {[
              { id: "calendar", label: "Google Calendar", icon: Calendar },
              { id: "whatsapp", label: "WhatsApp (Opt.)", icon: MessageCircle },
              { id: "cron", label: "Vercel / Cron", icon: Clock },
              { id: "defaults", label: "Defaults", icon: Bell },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id as typeof tab);
                    setFeedback(null);
                  }}
                  className={cn(
                    "flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition",
                    active
                      ? "bg-emerald-500 text-slate-950"
                      : "text-slate-400 hover:bg-white/5 hover:text-white"
                  )}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: GOOGLE CALENDAR DIRECT AUTO-SYNC (PRIMARY FREE PHONE ALERTS) */}
          {tab === "calendar" && (
            <div className="mt-5 space-y-4">
              {/* Connected Status Banner OR 2-Min Free Setup Card */}
              {settings.googleConnected ? (
                <div className="rounded-2xl border border-emerald-500/35 bg-emerald-500/10 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/20 text-emerald-300">
                        <CalendarCheck2 className="h-5 w-5" />
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-wider text-emerald-300">
                          Google Calendar Auto-Sync Connected!
                        </p>
                        <p className="text-xs text-slate-200">
                          Account:{" "}
                          <strong className="font-mono">
                            {settings.googleEmail || "Connected Google Account"}
                          </strong>
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={syncingAll}
                        onClick={handleSyncAllGoogle}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-3 py-2 text-xs font-bold text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50"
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
                    <code>30m → 10m → 5m → 1m → LIVE</code>) — works 24/7 even when your PC is off!
                  </p>
                </div>
              ) : (
                <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                      <Sparkles className="h-4 w-4 shrink-0" />
                      Instant Multi-Popup Phone Notifications (100% Free, No Card!)
                    </span>
                    <a
                      href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/30"
                    >
                      Enable Calendar API
                      <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  </div>

                  <p className="mt-1.5 text-xs text-slate-300">
                    Connect once → every NFT mint you add automatically rings on your phone at{" "}
                    <strong>30m, 10m, 5m, 1m &amp; MINT LIVE (0m)</strong> + instant Snooze popups!
                  </p>

                  <ol className="mt-3 space-y-2 text-xs text-slate-300">
                    <li className="flex gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[10px] font-bold text-emerald-300">
                        1
                      </span>
                      <span>
                        Open{" "}
                        <a
                          href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-emerald-300 underline"
                        >
                          Google Cloud Console
                        </a>{" "}
                        (free, no billing required) → Create a project → Click{" "}
                        <strong>Enable</strong> on <em>Google Calendar API</em>.
                      </span>
                    </li>
                    <li className="flex gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[10px] font-bold text-emerald-300">
                        2
                      </span>
                      <span>
                        Go to{" "}
                        <a
                          href="https://console.cloud.google.com/apis/credentials"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-semibold text-emerald-300 underline"
                        >
                          APIs &amp; Services → Credentials
                        </a>{" "}
                        → Configure OAuth Consent Screen (External, add your Gmail under{" "}
                        <strong>Test Users</strong>) → Click{" "}
                        <strong>Create Credentials → OAuth client ID → Web application</strong>.
                      </span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[10px] font-bold text-emerald-300">
                        3
                      </span>
                      <div className="flex-1 min-w-0">
                        <span>
                          Under <strong>Authorized redirect URIs</strong>, paste this exact URL:
                        </span>
                        <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/50 px-3 py-1.5 font-mono text-[11px] text-emerald-200">
                          <span className="truncate">{googleRedirectUri}</span>
                          <button
                            type="button"
                            onClick={() => copyText("gcal-uri", googleRedirectUri)}
                            className="inline-flex shrink-0 items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-[10px] text-white hover:bg-white/20"
                          >
                            {copiedKey === "gcal-uri" ? (
                              <Check className="h-3 w-3 text-emerald-400" />
                            ) : (
                              <Copy className="h-3 w-3" />
                            )}
                            {copiedKey === "gcal-uri" ? "Copied" : "Copy"}
                          </button>
                        </div>
                      </div>
                    </li>
                    <li className="flex gap-2">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[10px] font-bold text-emerald-300">
                        4
                      </span>
                      <span>
                        Copy the generated <strong>Client ID</strong> &amp;{" "}
                        <strong>Client Secret</strong> below and click{" "}
                        <strong>Save &amp; Connect Google Calendar</strong>!
                      </span>
                    </li>
                  </ol>
                </div>
              )}

              {/* Auto-Sync Toggle */}
              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-black/30 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-white">
                    Auto-Push Mints &amp; Snoozes to Phone Calendar
                  </p>
                  <p className="text-xs text-slate-400">
                    Instantly creates up to 5 phone popup alerts (30m, 10m, 5m, 1m, LIVE) on save
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={googleCalendarAutoSync}
                  onChange={(e) => setGoogleCalendarAutoSync(e.target.checked)}
                  className="h-5 w-5 accent-emerald-500"
                />
              </label>

              {/* OAuth Credentials Form */}
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Google OAuth Client ID
                  </label>
                  <input
                    type="text"
                    value={googleClientId}
                    onChange={(e) => setGoogleClientId(e.target.value)}
                    placeholder="123456789-xxxx.apps.googleusercontent.com"
                    className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-400"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Google OAuth Client Secret
                  </label>
                  <input
                    type="password"
                    value={googleClientSecret}
                    onChange={(e) => setGoogleClientSecret(e.target.value)}
                    placeholder={
                      settings.googleClientSecretConfigured
                        ? "•••••••• (Saved — leave blank to keep)"
                        : "GOCSPX-xxxxxxxxxxxxxxxx"
                    }
                    className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-400"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={connectingGcal}
                  onClick={handleSaveAndConnectGoogle}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110 disabled:opacity-50"
                >
                  {connectingGcal ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CalendarCheck2 className="h-4 w-4" />
                  )}
                  {settings.googleConnected
                    ? "Reconnect Google Calendar"
                    : "Save & Connect Google Calendar"}
                </button>
              </div>

              {/* Zero-Setup Fallback (.ics Feed) */}
              <div className="rounded-2xl border border-cyan-500/20 bg-cyan-500/[0.04] p-4">
                <h3 className="font-display text-xs font-bold uppercase tracking-wider text-cyan-300">
                  Alternative: Zero-Setup .ics Subscription Feed
                </h3>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  Every NFT card also includes <strong>1-Click Add to Google Calendar</strong> and{" "}
                  <strong>.ics Download (with VALARM triggers)</strong>. Or subscribe to your private feed URL:
                </p>

                <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-white/12 bg-black/50 p-2">
                  <code className="flex-1 truncate px-2 font-mono text-[11px] text-cyan-200">
                    {calendarFeedUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText("cal", calendarFeedUrl)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-cyan-500/20 px-2.5 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/30"
                  >
                    {copiedKey === "cal" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === "cal" ? "Copied" : "Copy"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSave({ regenerateCalendarToken: true })}
                    title="Regenerate private calendar feed URL"
                    className="rounded-lg bg-white/10 p-1.5 text-slate-300 hover:bg-white/20 hover:text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: OPTIONAL FREE WHATSAPP (CALLMEBOT) */}
          {tab === "whatsapp" && (
            <div className="mt-5 space-y-4">
              <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.06] p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-300">
                    <ShieldCheck className="h-4 w-4 shrink-0" />
                    Optional Free WhatsApp Setup (CallMeBot — No Card)
                  </span>
                  <a
                    href="https://www.callmebot.com/blog/free-api-whatsapp-messages/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-emerald-500/20 px-2.5 py-1 text-[11px] font-semibold text-emerald-200 transition hover:bg-emerald-500/30"
                  >
                    Official CallMeBot Page
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                </div>

                <ol className="mt-3 space-y-2 text-xs text-slate-300">
                  <li className="flex gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[10px] font-bold text-emerald-300">
                      1
                    </span>
                    <span>
                      Save CallMeBot&apos;s active WhatsApp phone number from the official page above.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[10px] font-bold text-emerald-300">
                      2
                    </span>
                    <div className="flex-1 min-w-0">
                      <span>Send this exact message to CallMeBot on WhatsApp:</span>
                      <div className="mt-1.5 flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/50 px-3 py-1.5 font-mono text-[11px] text-emerald-200">
                        <span className="truncate">{activationPhrase}</span>
                        <button
                          type="button"
                          onClick={() => copyText("phrase", activationPhrase)}
                          className="inline-flex shrink-0 items-center gap-1 rounded bg-white/10 px-2 py-0.5 text-[10px] text-white hover:bg-white/20"
                        >
                          {copiedKey === "phrase" ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedKey === "phrase" ? "Copied" : "Copy"}
                        </button>
                      </div>
                    </div>
                  </li>
                  <li className="flex gap-2">
                    <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 font-mono text-[10px] font-bold text-emerald-300">
                      3
                    </span>
                    <span>
                      Paste your WhatsApp number and received{" "}
                      <strong className="text-white">APIKEY</strong> below. (If CallMeBot is temporarily busy, use{" "}
                      <strong>Google Calendar</strong> or <strong>Telegram</strong>!)
                    </span>
                  </li>
                </ol>
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-black/30 px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-white">
                    Enable WhatsApp Reminders
                  </p>
                  <p className="text-xs text-slate-400">
                    Optional channel alongside Google Calendar phone alerts
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={whatsappEnabled}
                  onChange={(e) => setWhatsappEnabled(e.target.checked)}
                  className="h-5 w-5 accent-emerald-500"
                />
              </label>

              <div className="grid gap-3.5 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    Your WhatsApp Number (with Country Code)
                  </label>
                  <input
                    type="text"
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    placeholder="+919876543210"
                    className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5 font-mono text-sm text-white placeholder-slate-500 outline-none focus:border-emerald-400"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-slate-300">
                    CallMeBot Free API Key
                  </label>
                  <input
                    type="text"
                    value={callmebotApiKey}
                    onChange={(e) => setCallmebotApiKey(e.target.value)}
                    placeholder="e.g. 1234567"
                    className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5 font-mono text-sm text-white placeholder-slate-500 outline-none focus:border-emerald-400"
                  />
                </div>
              </div>

              <button
                type="button"
                disabled={testingWa || !whatsappPhone.trim() || !callmebotApiKey.trim()}
                onClick={handleTestWhatsApp}
                className="inline-flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-4 py-2.5 text-xs font-bold text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
              >
                {testingWa ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                Send Test WhatsApp Now
              </button>
            </div>
          )}

          {/* TAB 3: FREE 24/7 VERCEL CRON */}
          {tab === "cron" && (
            <div className="mt-5 space-y-4">
              {settings.isEphemeralDb && (
                <div className="flex items-start gap-2.5 rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3.5 text-xs text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                  <div>
                    <strong>Vercel Storage Notice:</strong> Set{" "}
                    <code>DATABASE_URL</code> &amp; <code>DATABASE_AUTH_TOKEN</code> from{" "}
                    <a
                      href="https://turso.tech"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      Turso (100% Free, No Card)
                    </a>{" "}
                    in Vercel Environment Variables so your saved NFTs &amp; Google Calendar connection persist permanently.
                  </div>
                </div>
              )}

              <div className="rounded-2xl border border-white/12 bg-black/35 p-4">
                <h3 className="font-display text-sm font-bold text-white">
                  Vercel Free Hosting + 24/7 Notifications
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  With <strong>Google Calendar Auto-Sync</strong> enabled, your phone already gets all 5 popup alerts 24/7 with <strong>zero cron needed</strong>! If you also want WhatsApp/Telegram alerts 24/7 on Vercel Free plan, point free <strong>cron-job.org</strong> here every 1 minute:
                </p>

                <div className="mt-3 flex items-center gap-2 rounded-xl border border-white/12 bg-black/50 p-2">
                  <code className="flex-1 truncate px-2 font-mono text-[11px] text-emerald-300">
                    {cronUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyText("cron", cronUrl)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20"
                  >
                    {copiedKey === "cron" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedKey === "cron" ? "Copied" : "Copy"}
                  </button>
                </div>

                <ol className="mt-3.5 space-y-2 text-xs text-slate-300">
                  <li>
                    1. Push repo to GitHub and import on{" "}
                    <strong>Vercel (Free Hobby)</strong>.
                  </li>
                  <li>
                    2. Add <code>DATABASE_URL</code> + <code>DATABASE_AUTH_TOKEN</code> (free Turso) +{" "}
                    <code>GOOGLE_CLIENT_ID</code> + <code>GOOGLE_CLIENT_SECRET</code> in Vercel Env Vars, and add{" "}
                    <code>https://your-app.vercel.app/api/google/callback</code> to Google Cloud Authorized Redirect URIs.
                  </li>
                  <li>
                    3. Optional: add the cron URL above to{" "}
                    <a
                      href="https://cron-job.org"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-emerald-300 underline"
                    >
                      cron-job.org
                    </a>{" "}
                    at <strong>Every 1 minute</strong> for WhatsApp/Telegram alerts too.
                  </li>
                </ol>
              </div>
            </div>
          )}

          {/* TAB 4: DEFAULTS & FREE TELEGRAM BACKUP */}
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

              <div className="rounded-2xl border border-white/10 bg-black/30 p-3.5">
                <p className="text-xs font-semibold text-slate-300">
                  Default Pre-Mint Reminders (Google Calendar sends top 5 closest as phone popups)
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

                <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={defaultFinalStretch}
                    onChange={(e) => setDefaultFinalStretch(e.target.checked)}
                    className="h-4 w-4 accent-amber-400"
                  />
                  Enable <strong>Final-Minute Snooze Mode (5m → 2m → 1m → LIVE)</strong> by default
                </label>
              </div>

              <div className="rounded-2xl border border-sky-500/20 bg-sky-500/[0.05] p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-sky-300">
                      Optional Free Telegram Backup (Forever Free)
                    </h4>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Get a bot token from @BotFather &amp; your Chat ID from @userinfobot
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={telegramEnabled}
                    onChange={(e) => setTelegramEnabled(e.target.checked)}
                    className="h-4 w-4 accent-sky-400"
                  />
                </div>

                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    value={telegramBotToken}
                    onChange={(e) => setTelegramBotToken(e.target.value)}
                    placeholder="Telegram Bot Token (from @BotFather)"
                    className="rounded-xl border border-white/12 bg-black/40 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-sky-400"
                  />
                  <input
                    type="text"
                    value={telegramChatId}
                    onChange={(e) => setTelegramChatId(e.target.value)}
                    placeholder="Your Telegram Chat ID"
                    className="rounded-xl border border-white/12 bg-black/40 px-3 py-2 font-mono text-xs text-white placeholder-slate-500 outline-none focus:border-sky-400"
                  />
                </div>

                <button
                  type="button"
                  disabled={testingTg || !telegramBotToken.trim() || !telegramChatId.trim()}
                  onClick={handleTestTelegram}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                >
                  {testingTg ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  Test Telegram Backup
                </button>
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
            onClick={() => handleSave()}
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
