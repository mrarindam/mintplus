"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Bell,
  BellRing,
  Calendar,
  CalendarCheck2,
  Clock,
  Flame,
  History,
  Link2,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from "lucide-react";
import { AddMintModal } from "./AddMintModal";
import { LiveAlertBanner, type ActiveAlertItem } from "./LiveAlertBanner";
import { LogsDrawer } from "./LogsDrawer";
import { MintCard } from "./MintCard";
import { SettingsModal } from "./SettingsModal";
import { playMintAlarmSound, showBrowserNotification } from "@/lib/sound";
import type {
  DispatchSummary,
  NftMintDTO,
  NotificationLogDTO,
  SettingsDTO,
} from "@/lib/types";
import { cn, formatCountdownParts } from "@/lib/utils";

const FALLBACK_SETTINGS: SettingsDTO = {
  whatsappEnabled: true,
  whatsappPhone: "",
  callmebotApiKey: "",
  telegramEnabled: false,
  telegramBotToken: "",
  telegramChatId: "",
  webSoundEnabled: true,
  defaultOffsets: [30, 10, 5, 1, 0],
  defaultFinalStretch: true,
  calendarFeedToken: "",
  timezone: "Asia/Kolkata",
  isEphemeralDb: false,
  cronProtected: false,
  googleClientId: "",
  googleClientSecretConfigured: false,
  googleEnvConfigured: false,
  googleConnected: false,
  googleEmail: "",
  googleCalendarAutoSync: true,
};

type FilterTab = "active" | "urgent" | "live" | "minted";

export function MintPulseApp() {
  const [mints, setMints] = useState<NftMintDTO[]>([]);
  const [settings, setSettings] = useState<SettingsDTO>(FALLBACK_SETTINGS);
  const [logs, setLogs] = useState<NotificationLogDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const [nowMs, setNowMs] = useState<number | null>(null);
  const [quickUrl, setQuickUrl] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<FilterTab>("active");

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [modalInitialUrl, setModalInitialUrl] = useState("");
  const [editingMint, setEditingMint] = useState<NftMintDTO | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<
    "calendar" | "whatsapp" | "cron" | "defaults"
  >("calendar");
  const [logsOpen, setLogsOpen] = useState(false);

  const [activeAlerts, setActiveAlerts] = useState<ActiveAlertItem[]>([]);
  const [snoozeTargetId, setSnoozeTargetId] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    type: "ok" | "err" | "info";
    text: string;
  } | null>(null);
  const [checkingDue, setCheckingDue] = useState(false);
  const [notifPermission, setNotifPermission] = useState<string>("default");

  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (text: string, type: "ok" | "err" | "info" = "ok") => {
      setToast({ text, type });
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => setToast(null), 4200);
    },
    []
  );

  const fetchAllData = useCallback(async () => {
    try {
      const [mintsRes, settingsRes, logsRes] = await Promise.all([
        fetch("/api/mints", { cache: "no-store" }),
        fetch("/api/settings", { cache: "no-store" }),
        fetch("/api/logs", { cache: "no-store" }),
      ]);

      if (mintsRes.ok) {
        const d = await mintsRes.json();
        setMints(d.mints ?? []);
      }
      if (settingsRes.ok) {
        const d = await settingsRes.json();
        if (d.settings) setSettings(d.settings);
      }
      if (logsRes.ok) {
        const d = await logsRes.json();
        setLogs(d.logs ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchLogs = useCallback(async () => {
    const res = await fetch("/api/logs", { cache: "no-store" });
    if (res.ok) {
      const d = await res.json();
      setLogs(d.logs ?? []);
    }
  }, []);

  const runDueCheck = useCallback(
    async (manual = false) => {
      if (manual) setCheckingDue(true);
      try {
        const res = await fetch("/api/cron/tick", { method: "POST" });
        if (!res.ok) return;
        const summary = (await res.json()) as DispatchSummary;

        if (summary.triggeredAlerts && summary.triggeredAlerts.length > 0) {
          if (settings.webSoundEnabled) {
            playMintAlarmSound(true);
          }

          const nextAlerts: ActiveAlertItem[] = summary.triggeredAlerts.map(
            (a) => {
              showBrowserNotification(
                `🔥 ${a.mintTitle} — ${a.label}`,
                "Click to open mint page now!",
                a.mintUrl
              );
              return {
                id: `${a.reminderId}-${Date.now()}`,
                mintId: a.mintId,
                mintTitle: a.mintTitle,
                mintUrl: a.mintUrl,
                label: a.label,
                mintAt: a.mintAt,
                whatsappStatus: a.whatsappStatus,
              };
            }
          );

          setActiveAlerts((prev) => [...nextAlerts, ...prev].slice(0, 5));
          await fetchAllData();
        } else if (manual) {
          showToast("All caught up — no due reminders right now.", "info");
        }
      } finally {
        if (manual) setCheckingDue(false);
      }
    },
    [fetchAllData, settings.webSoundEnabled, showToast]
  );

  // Initial load + check ?snooze=<mintId> query param from WhatsApp alert links
  useEffect(() => {
    fetchAllData();
    if (typeof window !== "undefined") {
      if ("Notification" in window) {
        setNotifPermission(Notification.permission);
      }
      const params = new URLSearchParams(window.location.search);
      const snoozeId = params.get("snooze");
      if (snoozeId) {
        setSnoozeTargetId(snoozeId);
      }
      const gcalStatus = params.get("gcal");
      if (gcalStatus === "connected") {
        showToast(
          "Google Calendar connected! New mints & snoozes will auto-pop on your phone.",
          "ok"
        );
        window.history.replaceState({}, "", "/");
      } else if (gcalStatus === "error") {
        const reason =
          params.get("reason") || "Could not connect Google Calendar.";
        showToast(reason, "err");
        setSettingsTab("calendar");
        setSettingsOpen(true);
        window.history.replaceState({}, "", "/");
      }
    }
  }, [fetchAllData, showToast]);

  // 1-second live countdown clock (client-only to prevent SSR hydration mismatch)
  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // 20-second live reminder heartbeat while tab is open
  useEffect(() => {
    const initialTimeout = setTimeout(() => {
      runDueCheck(false);
    }, 2500);
    const interval = setInterval(() => {
      runDueCheck(false);
    }, 20_000);
    return () => {
      clearTimeout(initialTimeout);
      clearInterval(interval);
    };
  }, [runDueCheck]);

  async function handleEnableBrowserNotifications() {
    if (typeof window === "undefined" || !("Notification" in window)) {
      showToast("Browser notifications are not supported here.", "err");
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === "granted") {
      showToast("Browser notifications enabled!", "ok");
      playMintAlarmSound(false);
    } else {
      showToast("Notification permission was denied in browser.", "err");
    }
  }

  function handleQuickPasteSubmit(e: React.FormEvent) {
    e.preventDefault();
    setEditingMint(null);
    setModalInitialUrl(quickUrl.trim());
    setAddModalOpen(true);
    setQuickUrl("");
  }

  function handleMintSaved(
    savedMint: NftMintDTO,
    isEdit: boolean,
    calendarSync?: { ok: boolean; detail: string } | null
  ) {
    setMints((prev) => {
      const next = isEdit
        ? prev.map((m) => (m.id === savedMint.id ? savedMint : m))
        : [...prev, savedMint];
      return next.sort((a, b) => a.mintAt - b.mintAt);
    });
    if (calendarSync?.ok) {
      showToast(
        `Saved "${savedMint.title}" & synced to Google Calendar (${calendarSync.detail})!`,
        "ok"
      );
      fetchLogs();
    } else {
      showToast(
        isEdit
          ? `Updated "${savedMint.title}"`
          : `Scheduled ${savedMint.reminders.length} reminders for "${savedMint.title}"!`,
        "ok"
      );
    }
  }

  async function handleSyncMintCalendar(mintId: string) {
    const res = await fetch(`/api/mints/${mintId}/sync-calendar`, {
      method: "POST",
    });
    const data = await res.json();
    fetchLogs();
    if (res.ok && data.ok) {
      if (data.mint) {
        setMints((prev) => prev.map((m) => (m.id === mintId ? data.mint : m)));
      }
      showToast(`Google Calendar updated! ${data.detail}`, "ok");
    } else {
      showToast(data.detail || "Connect Google Calendar in Setup first.", "err");
      setSettingsTab("calendar");
      setSettingsOpen(true);
    }
  }

  async function handleDeleteMint(id: string) {
    const res = await fetch(`/api/mints/${id}`, { method: "DELETE" });
    if (res.ok) {
      setMints((prev) => prev.filter((m) => m.id !== id));
      showToast("Mint removed from tracker.", "info");
    }
  }

  async function handleMarkMinted(mint: NftMintDTO) {
    const nextStatus =
      mint.status === "MINTED"
        ? mint.mintAt <= Date.now()
          ? "LIVE"
          : "UPCOMING"
        : "MINTED";
    const res = await fetch(`/api/mints/${mint.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (res.ok) {
      const d = await res.json();
      setMints((prev) => prev.map((m) => (m.id === mint.id ? d.mint : m)));
      showToast(
        nextStatus === "MINTED"
          ? `Marked "${mint.title}" as Minted!`
          : `Restored "${mint.title}" to active tracker.`,
        "ok"
      );
    }
  }

  async function handleSnooze(
    mintId: string,
    minutes: number,
    mode: "relative" | "before_mint" = "relative"
  ) {
    const res = await fetch(`/api/mints/${mintId}/snooze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode, minutes }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Could not add snooze alert.", "err");
      return;
    }
    setMints((prev) => prev.map((m) => (m.id === mintId ? data.mint : m)));
    if (data.calendarSynced) fetchLogs();
    showToast(
      mode === "before_mint"
        ? `Final alert set for ${minutes}m before mint${data.calendarSynced ? " (+ Google Calendar popup!)" : "!"}`
        : `Snoozed +${minutes}m${data.calendarSynced ? " & pushed popup to Google Calendar!" : " from now."}`,
      "ok"
    );
  }

  async function handleTestMintAlert(mintId: string) {
    const res = await fetch(`/api/mints/${mintId}/test-alert`, {
      method: "POST",
    });
    const data = await res.json();
    fetchLogs();
    if (res.ok && data.ok) {
      showToast("Test WhatsApp reminder sent! Check your phone.", "ok");
    } else {
      showToast(
        data.error || "Configure free CallMeBot WhatsApp in Setup first!",
        "err"
      );
      if (!settings.whatsappPhone || !settings.callmebotApiKey) {
        setSettingsTab("whatsapp");
        setSettingsOpen(true);
      }
    }
  }

  async function handleToggleSound() {
    const next = !settings.webSoundEnabled;
    setSettings((s) => ({ ...s, webSoundEnabled: next }));
    await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ webSoundEnabled: next }),
    });
    if (next) playMintAlarmSound(false);
  }

  async function handleClearLogs() {
    const res = await fetch("/api/logs", { method: "DELETE" });
    if (res.ok) {
      setLogs([]);
      showToast("Delivery logs cleared.", "info");
    }
  }

  // Computed metrics & filtered lists
  const whatsappConnected = Boolean(
    settings.whatsappEnabled &&
      settings.whatsappPhone.trim() &&
      settings.callmebotApiKey.trim()
  );

  const currentNow = nowMs ?? 0;

  const stats = useMemo(() => {
    const active = mints.filter(
      (m) => m.status !== "MINTED" && m.status !== "ARCHIVED"
    );
    const live = active.filter(
      (m) => m.status === "LIVE" || (currentNow > 0 && m.mintAt <= currentNow)
    );
    const urgent = active.filter(
      (m) =>
        currentNow > 0 &&
        m.mintAt > currentNow &&
        m.mintAt - currentNow <= 60 * 60_000
    );
    const nextUpcoming = active
      .filter((m) => currentNow === 0 || m.mintAt > currentNow)
      .sort((a, b) => a.mintAt - b.mintAt)[0];
    const pendingAlerts = active.reduce(
      (acc, m) =>
        acc + m.reminders.filter((r) => r.status === "PENDING").length,
      0
    );
    return {
      activeCount: active.length,
      liveCount: live.length,
      urgentCount: urgent.length,
      pendingAlerts,
      nextUpcoming,
    };
  }, [mints, currentNow]);

  const filteredMints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return mints.filter((m) => {
      if (q) {
        const hay = `${m.title} ${m.url} ${m.chain} ${m.mintStage} ${m.notes || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      const isMinted = m.status === "MINTED" || m.status === "ARCHIVED";
      const isLive =
        !isMinted && (m.status === "LIVE" || (currentNow > 0 && m.mintAt <= currentNow));
      const isUrgent =
        !isMinted && !isLive && currentNow > 0 && m.mintAt - currentNow <= 60 * 60_000;

      if (filter === "minted") return isMinted;
      if (filter === "live") return isLive;
      if (filter === "urgent") return isUrgent || isLive;
      return !isMinted;
    });
  }, [mints, searchQuery, filter, currentNow]);

  const snoozeTargetMint = useMemo(
    () => (snoozeTargetId ? mints.find((m) => m.id === snoozeTargetId) ?? null : null),
    [mints, snoozeTargetId]
  );

  const utcClock = nowMs ? new Date(nowMs).toISOString().slice(11, 19) : "--:--:--";

  return (
    <div className="bg-grid-subtle relative min-h-screen pb-24">
      {/* Top Sticky Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#06080E]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="relative flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 shadow-lg shadow-emerald-500/20">
              <Zap className="h-5 w-5 fill-slate-950" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-lg font-bold tracking-tight text-white">
                  MintPulse
                </h1>
                <span className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  100% Free
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Personal NFT Mint Countdown &amp; WhatsApp Bot
              </p>
            </div>
          </div>

          {/* Right Action Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Live UTC Clock */}
            <div className="hidden items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-1.5 font-mono text-xs text-slate-300 md:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              <span>{utcClock} UTC</span>
            </div>

            {/* Primary Phone Alerts: Google Calendar Connect Pill */}
            <button
              type="button"
              onClick={() => {
                setSettingsTab("calendar");
                setSettingsOpen(true);
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition",
                settings.googleConnected
                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                  : "border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25"
              )}
            >
              {settings.googleConnected ? (
                <CalendarCheck2 className="h-3.5 w-3.5" />
              ) : (
                <Calendar className="h-3.5 w-3.5" />
              )}
              {settings.googleConnected
                ? "G-Cal Synced"
                : "Connect Google Calendar"}
            </button>

            {/* Optional WhatsApp Setup Pill */}
            <button
              type="button"
              onClick={() => {
                setSettingsTab("whatsapp");
                setSettingsOpen(true);
              }}
              className={cn(
                "hidden items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition sm:inline-flex",
                whatsappConnected
                  ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25"
                  : "border-white/12 bg-white/[0.04] text-slate-300 hover:bg-white/10 hover:text-white"
              )}
            >
              <MessageCircle className="h-3.5 w-3.5" />
              {whatsappConnected ? "WhatsApp Ready" : "WhatsApp"}
            </button>

            {/* Sound Toggle */}
            <button
              type="button"
              onClick={handleToggleSound}
              title={
                settings.webSoundEnabled
                  ? "Mute dashboard alarm sound"
                  : "Enable dashboard alarm sound"
              }
              className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              {settings.webSoundEnabled ? (
                <Volume2 className="h-4 w-4 text-emerald-300" />
              ) : (
                <VolumeX className="h-4 w-4 text-slate-500" />
              )}
            </button>

            {/* Delivery Logs */}
            <button
              type="button"
              onClick={() => {
                fetchLogs();
                setLogsOpen(true);
              }}
              title="View reminder delivery logs"
              className="relative rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <History className="h-4 w-4" />
              {logs.length > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-cyan-500 px-1 font-mono text-[9px] font-bold text-slate-950">
                  {Math.min(99, logs.length)}
                </span>
              )}
            </button>

            {/* Settings */}
            <button
              type="button"
              onClick={() => {
                setSettingsTab("cron");
                setSettingsOpen(true);
              }}
              title="Settings & Vercel 24/7 Setup"
              className="rounded-xl border border-white/10 bg-white/[0.04] p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <Settings className="h-4 w-4" />
            </button>

            {/* Primary Add CTA */}
            <button
              type="button"
              onClick={() => {
                setEditingMint(null);
                setModalInitialUrl("");
                setAddModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              Add NFT Mint
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {/* Hero Quick-Paste Intake Bar */}
        <section className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#0E1627]/95 via-[#0B101D]/95 to-[#0A131E]/95 p-5 shadow-2xl shadow-black/40 sm:p-6">
          <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
                <Sparkles className="h-3.5 w-3.5" />
                Paste any OpenSea, Magic Eden, Zora, X or Mint Website link
              </div>
              <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Never Miss an NFT Mint Window Again
              </h2>
              <p className="mt-1 text-xs text-slate-400 sm:text-sm">
                Save your mint link, set a countdown or exact time, and get automatic{" "}
                <strong className="text-slate-200">WhatsApp</strong> &amp;{" "}
                <strong className="text-slate-200">Google Calendar</strong> reminders down to the final 1-minute snooze.
              </p>
            </div>

            {notifPermission === "default" && (
              <button
                type="button"
                onClick={handleEnableBrowserNotifications}
                className="inline-flex shrink-0 items-center gap-2 self-start rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3.5 py-2 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/20 lg:self-center"
              >
                <BellRing className="h-4 w-4" />
                Enable Desktop Alerts
              </button>
            )}
          </div>

          <form
            onSubmit={handleQuickPasteSubmit}
            className="mt-4 flex flex-col gap-2.5 sm:flex-row"
          >
            <div className="relative flex-1">
              <Link2 className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={quickUrl}
                onChange={(e) => setQuickUrl(e.target.value)}
                placeholder="Paste NFT link here (e.g. https://opensea.io/collection/...) and press Enter..."
                className="w-full rounded-2xl border border-white/12 bg-black/50 py-3.5 pl-11 pr-4 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-400/60"
              />
            </div>
            <button
              type="submit"
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-6 py-3.5 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110"
            >
              <Plus className="h-4 w-4 stroke-[2.5]" />
              Set Mint Reminder
            </button>
          </form>
        </section>

        {/* Live Telemetry Stats Strip */}
        <section className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A]/85 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Active Mints</span>
              <Flame className="h-4 w-4 text-emerald-400" />
            </div>
            <p className="mt-1.5 font-display text-2xl font-bold text-white">
              {stats.activeCount}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {stats.liveCount} live now • {stats.urgentCount} within 1h
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A]/85 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Next Mint In</span>
              <Clock className="h-4 w-4 text-cyan-400" />
            </div>
            <p className="tabular-clock mt-1.5 truncate text-xl font-bold text-cyan-300">
              {stats.nextUpcoming && nowMs
                ? formatCountdownParts(stats.nextUpcoming.mintAt - nowMs).compact
                : stats.liveCount > 0
                  ? "LIVE NOW!"
                  : "—"}
            </p>
            <p className="mt-0.5 truncate text-[11px] text-slate-500">
              {stats.nextUpcoming ? stats.nextUpcoming.title : "Add a mint link above"}
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A]/85 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Scheduled Alerts</span>
              <Bell className="h-4 w-4 text-amber-400" />
            </div>
            <p className="mt-1.5 font-display text-2xl font-bold text-white">
              {stats.pendingAlerts}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Auto-checked every 20s live + cron
            </p>
          </div>

          <div className="rounded-2xl border border-white/[0.08] bg-[#0B0F1A]/85 p-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Phone Alerts (G-Cal)</span>
              <Activity
                className={cn(
                  "h-4 w-4",
                  settings.googleConnected ? "text-emerald-400" : "text-cyan-400"
                )}
              />
            </div>
            <p
              className={cn(
                "mt-1.5 font-display text-lg font-bold",
                settings.googleConnected ? "text-emerald-300" : "text-cyan-300"
              )}
            >
              {settings.googleConnected ? "Auto-Synced" : "Connect Free"}
            </p>
            <button
              type="button"
              onClick={() => {
                setSettingsTab("calendar");
                setSettingsOpen(true);
              }}
              className="mt-0.5 max-w-full truncate text-[11px] font-medium text-cyan-300 hover:underline"
            >
              {settings.googleConnected
                ? settings.googleEmail || "5 rapid phone popups active"
                : "2-min Google Calendar setup →"}
            </button>
          </div>
        </section>

        {/* Filter Bar + Search + Check Due Now */}
        <section className="mt-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "active", label: `Active (${stats.activeCount})` },
                {
                  id: "urgent",
                  label: `Urgent <1h (${stats.urgentCount + stats.liveCount})`,
                },
                { id: "live", label: `Live Now (${stats.liveCount})` },
                {
                  id: "minted",
                  label: `Minted (${mints.filter((m) => m.status === "MINTED").length})`,
                },
              ] as Array<{ id: FilterTab; label: string }>
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setFilter(t.id)}
                className={cn(
                  "rounded-xl border px-3.5 py-1.5 text-xs font-semibold transition",
                  filter === t.id
                    ? "border-emerald-400/50 bg-emerald-500/20 text-emerald-200"
                    : "border-white/10 bg-white/[0.03] text-slate-400 hover:bg-white/[0.07] hover:text-white"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search collection, chain..."
                className="w-full rounded-xl border border-white/10 bg-black/40 py-2 pl-9 pr-3 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400/60"
              />
            </div>

            <button
              type="button"
              disabled={checkingDue}
              onClick={() => runDueCheck(true)}
              title="Run reminder check now"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-semibold text-slate-200 transition hover:bg-white/10 disabled:opacity-50"
            >
              <RefreshCw
                className={cn("h-3.5 w-3.5", checkingDue && "animate-spin")}
              />
              Check Now
            </button>
          </div>
        </section>

        {/* Mints Grid */}
        <section className="mt-5">
          {loading ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-64 animate-pulse rounded-2xl border border-white/[0.06] bg-white/[0.03]"
                />
              ))}
            </div>
          ) : filteredMints.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/12 bg-[#0B0F1A]/50 px-6 py-16 text-center">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/25">
                <Flame className="h-7 w-7" />
              </div>
              <h3 className="mt-4 font-display text-lg font-bold text-white">
                {filter === "active" && mints.length === 0
                  ? "No NFT Mints Tracked Yet"
                  : "No Mints Match This Filter"}
              </h3>
              <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                Paste any OpenSea, Magic Eden, Zora, X/Twitter, or custom mint link above. Set how many hours/minutes until live (or exact time), pick your reminder offsets (like 10m, 5m, 1m), and MintPulse will alert your WhatsApp &amp; Google Calendar automatically!
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setEditingMint(null);
                    setModalInitialUrl("");
                    setAddModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 hover:brightness-110"
                >
                  <Plus className="h-4 w-4" />
                  Add Your First NFT Mint
                </button>
                {!settings.googleConnected && (
                  <button
                    type="button"
                    onClick={() => {
                      setSettingsTab("calendar");
                      setSettingsOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-4 py-2.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/20"
                  >
                    <CalendarCheck2 className="h-4 w-4" />
                    Connect Google Calendar (Free)
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-3">
              {filteredMints.map((mint) => (
                <MintCard
                  key={mint.id}
                  mint={mint}
                  nowMs={currentNow || mint.mintAt - 1000}
                  timezone={settings.timezone}
                  googleConnected={settings.googleConnected}
                  onEdit={(m) => {
                    setEditingMint(m);
                    setModalInitialUrl("");
                    setAddModalOpen(true);
                  }}
                  onDelete={handleDeleteMint}
                  onMarkMinted={handleMarkMinted}
                  onSnooze={handleSnooze}
                  onSyncCalendar={handleSyncMintCalendar}
                  onOpenCalendarSetup={() => {
                    setSettingsTab("calendar");
                    setSettingsOpen(true);
                  }}
                  onTestAlert={handleTestMintAlert}
                />
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Modals & Drawers */}
      <AddMintModal
        isOpen={addModalOpen}
        onClose={() => {
          setAddModalOpen(false);
          setEditingMint(null);
          setModalInitialUrl("");
        }}
        initialUrl={modalInitialUrl}
        editingMint={editingMint}
        defaultOffsets={settings.defaultOffsets}
        defaultFinalStretch={settings.defaultFinalStretch}
        timezone={settings.timezone}
        googleConnected={settings.googleConnected}
        onSaved={handleMintSaved}
      />

      <SettingsModal
        isOpen={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdated={(next) => setSettings(next)}
        onRefreshAll={fetchAllData}
      />

      <LogsDrawer
        isOpen={logsOpen}
        onClose={() => setLogsOpen(false)}
        logs={logs}
        timezone={settings.timezone}
        onClear={handleClearLogs}
      />

      <LiveAlertBanner
        alerts={activeAlerts}
        onSnooze={handleSnooze}
        onDismiss={(id) =>
          setActiveAlerts((prev) => prev.filter((a) => a.id !== id))
        }
        snoozeTargetMint={snoozeTargetMint}
        onCloseSnoozeTarget={() => setSnoozeTargetId(null)}
      />

      {/* Floating Toast */}
      {toast && (
        <div
          className={cn(
            "fixed left-1/2 top-20 z-50 -translate-x-1/2 rounded-2xl border px-4 py-2.5 text-xs font-semibold shadow-2xl backdrop-blur-xl",
            toast.type === "ok" &&
              "border-emerald-400/40 bg-[#0B1F1B]/95 text-emerald-200",
            toast.type === "err" &&
              "border-rose-400/40 bg-[#220D15]/95 text-rose-200",
            toast.type === "info" &&
              "border-cyan-400/40 bg-[#0D1929]/95 text-cyan-200"
          )}
        >
          {toast.text}
        </div>
      )}
    </div>
  );
}
