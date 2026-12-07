"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlarmClock,
  Check,
  Clock,
  Flame,
  Link2,
  Loader2,
  Plus,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import type {
  ChainType,
  MarketplaceType,
  MintStage,
  NftMintDTO,
  ParsedNftMeta,
} from "@/lib/types";
import { cn, formatOffsetLabel, formatReadableDateTime } from "@/lib/utils";

interface AddMintModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialUrl?: string;
  editingMint?: NftMintDTO | null;
  defaultOffsets: number[];
  defaultFinalStretch: boolean;
  timezone: string;
  googleConnected: boolean;
  onSaved: (
    mint: NftMintDTO,
    isEdit: boolean,
    calendarSync?: { ok: boolean; detail: string } | null
  ) => void;
}

const PRESET_OFFSETS = [1440, 240, 60, 30, 15, 10, 5, 2, 1, 0];
const QUICK_COUNTDOWNS = [
  { label: "+15m", hours: 0, mins: 15 },
  { label: "+30m", hours: 0, mins: 30 },
  { label: "+1h", hours: 1, mins: 0 },
  { label: "+2h", hours: 2, mins: 0 },
  { label: "+4h", hours: 4, mins: 0 },
  { label: "+5h", hours: 5, mins: 0 },
  { label: "+12h", hours: 12, mins: 0 },
  { label: "+24h", hours: 24, mins: 0 },
];

const CHAINS: ChainType[] = [
  "ETH",
  "SOL",
  "BASE",
  "POLYGON",
  "ARB",
  "BTC",
  "MONAD",
  "OTHER",
];
const STAGES: MintStage[] = ["PUBLIC", "WL", "FCFS", "GTD"];

function toLocalInputParts(epochMs: number, useUtc: boolean): {
  date: string;
  time: string;
} {
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  if (useUtc) {
    return {
      date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
      time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`,
    };
  }
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

export function AddMintModal({
  isOpen,
  onClose,
  initialUrl = "",
  editingMint = null,
  defaultOffsets,
  defaultFinalStretch,
  timezone,
  googleConnected,
  onSaved,
}: AddMintModalProps) {
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [marketplace, setMarketplace] = useState<MarketplaceType>("custom");
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [chain, setChain] = useState<ChainType>("ETH");
  const [mintStage, setMintStage] = useState<MintStage>("PUBLIC");
  const [mintPrice, setMintPrice] = useState("");
  const [notes, setNotes] = useState("");

  // Time modes: countdown ("Live in 4h 30m") OR exact date/time
  const [timeMode, setTimeMode] = useState<"countdown" | "exact">("countdown");
  const [relHours, setRelHours] = useState<number>(4);
  const [relMins, setRelMins] = useState<number>(0);

  const [exactUseUtc, setExactUseUtc] = useState(false);
  const [exactDate, setExactDate] = useState("");
  const [exactTime, setExactTime] = useState("");

  const [offsets, setOffsets] = useState<number[]>(defaultOffsets);
  const [customOffsetInput, setCustomOffsetInput] = useState("");
  const [finalStretchSnooze, setFinalStretchSnooze] = useState(
    defaultFinalStretch
  );

  const [parsing, setParsing] = useState(false);
  const [parseFeedback, setParseFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Initialize form whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setParseFeedback(null);

    if (editingMint) {
      setUrl(editingMint.url);
      setTitle(editingMint.title);
      setMarketplace(editingMint.marketplace);
      setImageUrl(editingMint.imageUrl);
      setChain(editingMint.chain);
      setMintStage(editingMint.mintStage);
      setMintPrice(editingMint.mintPrice || "");
      setNotes(editingMint.notes || "");
      setTimeMode("exact");
      setExactUseUtc(false);
      const parts = toLocalInputParts(editingMint.mintAt, false);
      setExactDate(parts.date);
      setExactTime(parts.time);
      const existingOffsets = Array.from(
        new Set(
          editingMint.reminders
            .filter((r) => r.offsetMinutes >= 0 && r.status !== "CANCELLED")
            .map((r) => r.offsetMinutes)
        )
      );
      setOffsets(existingOffsets.length > 0 ? existingOffsets : defaultOffsets);
      setFinalStretchSnooze(editingMint.finalStretchSnooze);
    } else {
      setUrl(initialUrl);
      setTitle("");
      setMarketplace("custom");
      setImageUrl(null);
      setChain("ETH");
      setMintStage("PUBLIC");
      setMintPrice("");
      setNotes("");
      setTimeMode("countdown");
      setRelHours(4);
      setRelMins(0);
      const defaultTarget = Date.now() + 4 * 3600_000;
      const parts = toLocalInputParts(defaultTarget, false);
      setExactDate(parts.date);
      setExactTime(parts.time);
      setExactUseUtc(false);
      setOffsets(defaultOffsets);
      setFinalStretchSnooze(defaultFinalStretch);
    }
  }, [isOpen, editingMint, initialUrl, defaultOffsets, defaultFinalStretch]);

  // Auto-parse when opened with a pasted URL from quick-add bar
  useEffect(() => {
    if (isOpen && !editingMint && initialUrl.trim().length > 6) {
      handleAutoParse(initialUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialUrl, editingMint]);

  const computedMintAt = useMemo(() => {
    if (timeMode === "countdown") {
      const totalMins = Math.max(1, (Number(relHours) || 0) * 60 + (Number(relMins) || 0));
      return Date.now() + totalMins * 60_000;
    }
    if (!exactDate || !exactTime) return Date.now() + 3600_000;
    const iso = exactUseUtc
      ? `${exactDate}T${exactTime}:00Z`
      : `${exactDate}T${exactTime}:00`;
    const parsed = Date.parse(iso);
    return Number.isFinite(parsed) ? parsed : Date.now() + 3600_000;
  }, [timeMode, relHours, relMins, exactDate, exactTime, exactUseUtc]);

  async function handleAutoParse(targetUrl = url) {
    const trimmed = targetUrl.trim();
    if (!trimmed) return;
    setParsing(true);
    setParseFeedback(null);
    setError(null);
    try {
      const res = await fetch("/api/nft/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = (await res.json()) as ParsedNftMeta & { error?: string };
      if (!res.ok) {
        setParseFeedback(data.error || "Could not auto-fetch link.");
        return;
      }
      setUrl(data.url);
      if (!title || !editingMint) {
        setTitle(data.title);
      }
      setMarketplace(data.marketplace);
      setChain(data.chain);
      if (data.imageUrl) setImageUrl(data.imageUrl);

      if (data.detectedMintAt) {
        setTimeMode("exact");
        setExactUseUtc(false);
        const parts = toLocalInputParts(data.detectedMintAt, false);
        setExactDate(parts.date);
        setExactTime(parts.time);
        setParseFeedback(
          `✨ ${data.detectedNote || "Auto-detected mint time from link!"}`
        );
      } else if (data.fetchWarning) {
        setParseFeedback(data.fetchWarning);
      } else {
        setParseFeedback("Metadata fetched! Confirm mint time below.");
      }
    } catch {
      setParseFeedback("Network error while fetching link metadata.");
    } finally {
      setParsing(false);
    }
  }

  function toggleOffset(val: number) {
    setOffsets((prev) =>
      prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val].sort((a, b) => b - a)
    );
  }

  function handleAddCustomOffset() {
    const mins = parseInt(customOffsetInput, 10);
    if (!Number.isFinite(mins) || mins < 0 || mins > 10080) return;
    if (!offsets.includes(mins)) {
      setOffsets((prev) => [...prev, mins].sort((a, b) => b - a));
    }
    setCustomOffsetInput("");
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const normalizedUrl = /^https?:\/\//i.test(url.trim())
      ? url.trim()
      : `https://${url.trim()}`;

    if (!title.trim()) {
      setError("Please give this NFT mint a name.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        url: normalizedUrl,
        marketplace,
        imageUrl: imageUrl || null,
        chain,
        mintPrice: mintPrice.trim() || null,
        mintStage,
        mintAt: computedMintAt,
        offsets,
        finalStretchSnooze,
        notes: notes.trim() || null,
      };

      const endpoint = editingMint
        ? `/api/mints/${editingMint.id}`
        : "/api/mints";
      const method = editingMint ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save NFT reminder.");
        return;
      }

      onSaved(data.mint, Boolean(editingMint), data.calendarSync ?? null);
      onClose();
    } catch {
      setError("Network error while saving mint.");
    } finally {
      setSubmitting(false);
    }
  }

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-md">
      <div className="relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/12 bg-[#0B101D] shadow-2xl shadow-black/80">
        {/* Sticky Header */}
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-white/[0.08] px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400/20 to-cyan-500/20 text-emerald-300 ring-1 ring-emerald-400/30">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                {editingMint ? "Edit NFT Mint Reminder" : "Add New NFT Mint Reminder"}
              </h2>
              <p className="text-xs text-slate-400">
                Paste OpenSea, Magic Eden, X, or any mint link — get WhatsApp & Calendar alerts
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

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
        >
          <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {/* 1. Link Input + Auto Fetch */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300">
              NFT / Mint Website Link *
            </label>
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  type="text"
                  required
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://opensea.io/collection/... or any mint site"
                  className="w-full rounded-xl border border-white/12 bg-black/40 py-2.5 pl-10 pr-3 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-400/60"
                />
              </div>
              <button
                type="button"
                disabled={parsing || !url.trim()}
                onClick={() => handleAutoParse(url)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/15 px-3.5 py-2.5 text-xs font-semibold text-cyan-200 transition hover:bg-cyan-500/25 disabled:opacity-50"
              >
                {parsing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Wand2 className="h-4 w-4" />
                )}
                Auto-Fetch
              </button>
            </div>
            {parseFeedback && (
              <p className="mt-1.5 text-xs text-cyan-300/90">{parseFeedback}</p>
            )}
          </div>

          {/* 2. Collection Name & Quick Metadata */}
          <div className="grid gap-4 sm:grid-cols-12">
            <div className="sm:col-span-7">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300">
                NFT / Collection Name *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Pudgy Penguins Drop"
                className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-400/60"
              />
            </div>

            <div className="sm:col-span-5">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-300">
                Mint Price (Optional)
              </label>
              <input
                type="text"
                value={mintPrice}
                onChange={(e) => setMintPrice(e.target.value)}
                placeholder="Free / 0.05 ETH / 1.5 SOL"
                className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-400/60"
              />
            </div>
          </div>

          {/* Chain & Stage Chips */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Blockchain
              </label>
              <div className="flex flex-wrap gap-1.5">
                {CHAINS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setChain(c)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-xs font-semibold transition",
                      chain === c
                        ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                        : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                    )}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Mint Phase
              </label>
              <div className="flex flex-wrap gap-1.5">
                {STAGES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setMintStage(st)}
                    className={cn(
                      "rounded-lg border px-3 py-1 text-xs font-semibold transition",
                      mintStage === st
                        ? "border-cyan-400/60 bg-cyan-500/20 text-cyan-200"
                        : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                    )}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 3. Mint Time Selector (Countdown OR Exact Date/Time) */}
          <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white">
                <Clock className="h-4 w-4 text-emerald-400" />
                When Does Mint Go Live?
              </span>

              <div className="inline-flex rounded-xl border border-white/10 bg-black/50 p-1">
                <button
                  type="button"
                  onClick={() => setTimeMode("countdown")}
                  className={cn(
                    "rounded-lg px-3 py-1 text-xs font-semibold transition",
                    timeMode === "countdown"
                      ? "bg-emerald-500 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  )}
                >
                  Countdown (In X hrs)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const parts = toLocalInputParts(computedMintAt, exactUseUtc);
                    setExactDate(parts.date);
                    setExactTime(parts.time);
                    setTimeMode("exact");
                  }}
                  className={cn(
                    "rounded-lg px-3 py-1 text-xs font-semibold transition",
                    timeMode === "exact"
                      ? "bg-emerald-500 text-slate-950"
                      : "text-slate-400 hover:text-white"
                  )}
                >
                  Exact Date & Time
                </button>
              </div>
            </div>

            {timeMode === "countdown" ? (
              <div className="mt-3.5 space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_COUNTDOWNS.map((q) => {
                    const active = relHours === q.hours && relMins === q.mins;
                    return (
                      <button
                        key={q.label}
                        type="button"
                        onClick={() => {
                          setRelHours(q.hours);
                          setRelMins(q.mins);
                        }}
                        className={cn(
                          "rounded-lg border px-2.5 py-1 text-xs font-semibold transition",
                          active
                            ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                            : "border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/10"
                        )}
                      >
                        {q.label}
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Hours from now
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={720}
                      value={relHours}
                      onChange={(e) => setRelHours(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-xl border border-white/12 bg-black/50 px-3 py-2 font-mono text-sm text-white outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Minutes from now
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={relMins}
                      onChange={(e) => setRelMins(Math.max(0, Math.min(59, Number(e.target.value) || 0)))}
                      className="w-full rounded-xl border border-white/12 bg-black/50 px-3 py-2 font-mono text-sm text-white outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div className="mt-3.5 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Mint Date
                    </label>
                    <input
                      type="date"
                      required
                      value={exactDate}
                      onChange={(e) => setExactDate(e.target.value)}
                      className="w-full rounded-xl border border-white/12 bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-emerald-400"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] text-slate-400">
                      Mint Time ({exactUseUtc ? "UTC" : "Local"})
                    </label>
                    <input
                      type="time"
                      required
                      value={exactTime}
                      onChange={(e) => setExactTime(e.target.value)}
                      className="w-full rounded-xl border border-white/12 bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>

                <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={exactUseUtc}
                    onChange={(e) => setExactUseUtc(e.target.checked)}
                    className="h-4 w-4 rounded border-white/20 bg-black/40 accent-emerald-500"
                  />
                  Input time is in <strong>UTC</strong> (useful for X / Discord NFT announcements)
                </label>
              </div>
            )}

            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-3 py-2 text-xs">
              <span className="text-slate-400">Calculated Mint Time:</span>
              <span className="font-mono font-semibold text-emerald-300">
                {formatReadableDateTime(computedMintAt, timezone)} (
                {new Date(computedMintAt).toISOString().slice(11, 16)} UTC)
              </span>
            </div>
          </div>

          {/* 4. Custom Reminders & Final-Minute Snooze */}
          <div className="rounded-2xl border border-white/10 bg-black/30 p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-white">
                <AlarmClock className="h-4 w-4 text-amber-400" />
                Phone Reminder Schedule (Google Calendar &amp; Alerts)
              </span>
              <span className="text-[11px] text-slate-400">
                {offsets.length} selected
              </span>
            </div>

            {googleConnected && (
              <p className="mt-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                <strong>Google Calendar Auto-Sync ON:</strong> Your 5 closest alerts (including 5m, 1m &amp; MINT LIVE) will automatically pop up on your phone!
              </p>
            )}

            <div className="mt-3 flex flex-wrap gap-1.5">
              {Array.from(new Set([...PRESET_OFFSETS, ...offsets]))
                .sort((a, b) => b - a)
                .map((m) => {
                  const selected = offsets.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      onClick={() => toggleOffset(m)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition",
                        selected
                          ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-200"
                          : "border-white/10 bg-white/[0.03] text-slate-400 hover:text-white"
                      )}
                    >
                      {selected && <Check className="h-3 w-3" />}
                      {formatOffsetLabel(m)}
                    </button>
                  );
                })}
            </div>

            {/* Add custom minutes */}
            <div className="mt-3 flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={10080}
                value={customOffsetInput}
                onChange={(e) => setCustomOffsetInput(e.target.value)}
                placeholder="Custom mins before (e.g. 7, 12, 45)"
                className="flex-1 rounded-xl border border-white/12 bg-black/50 px-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                onClick={handleAddCustomOffset}
                className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/15"
              >
                <Plus className="h-3.5 w-3.5" />
                Add
              </button>
            </div>

            {/* Final-Minute Auto-Snooze Toggle */}
            <label className="mt-3.5 flex cursor-pointer items-start gap-3 rounded-xl border border-amber-400/25 bg-amber-500/10 p-3">
              <input
                type="checkbox"
                checked={finalStretchSnooze}
                onChange={(e) => setFinalStretchSnooze(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded accent-amber-400"
              />
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold text-amber-200">
                  <Sparkles className="h-3.5 w-3.5" />
                  Final-Minute Snooze Mode (5m → 2m → 1m → LIVE)
                </p>
                <p className="mt-0.5 text-[11px] text-amber-200/75">
                  Automatically fires rapid snooze alerts during the final 5 minutes including a{" "}
                  <strong>last 1-minute warning</strong> so you never miss the mint button.
                </p>
              </div>
            </label>
          </div>

          {/* 5. Notes */}
          <div>
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">
              Notes (Optional — Wallet, Allowlist, Gas Tip)
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Use Burner Wallet #2, FCFS max 2 per wallet"
              className="w-full rounded-xl border border-white/12 bg-black/40 px-3.5 py-2 text-sm text-white placeholder-slate-500 outline-none transition focus:border-emerald-400/60"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200">
              {error}
            </div>
          )}
          </div>

          {/* Sticky Footer Buttons */}
          <div className="flex shrink-0 items-center justify-end gap-2.5 border-t border-white/[0.08] bg-[#0B101D] px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-5 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110 disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
              {editingMint ? "Save Changes" : "Save & Schedule Reminders"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
