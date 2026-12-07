import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { MarketplaceType } from "./types";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatOffsetLabel(offsetMinutes: number): string {
  if (offsetMinutes === 0) return "MINT LIVE!";
  if (offsetMinutes < 0) return "Snooze Alert";
  if (offsetMinutes < 60) return `${offsetMinutes}m before`;
  const hours = Math.floor(offsetMinutes / 60);
  const mins = offsetMinutes % 60;
  if (mins === 0) {
    if (hours >= 24 && hours % 24 === 0) {
      return `${hours / 24}d before`;
    }
    return `${hours}h before`;
  }
  return `${hours}h ${mins}m before`;
}

export function formatCountdownParts(diffMs: number): {
  isPast: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  compact: string;
} {
  if (diffMs <= 0) {
    return {
      isPast: true,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      compact: "LIVE NOW",
    };
  }
  const totalSec = Math.floor(diffMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  let compact = "";
  if (days > 0) compact = `${days}d ${hours}h ${minutes}m`;
  else if (hours > 0) compact = `${hours}h ${minutes}m ${seconds}s`;
  else if (minutes > 0) compact = `${minutes}m ${seconds}s`;
  else compact = `${seconds}s`;

  return { isPast: false, days, hours, minutes, seconds, compact };
}

export function formatReadableDateTime(
  epochMs: number,
  timezone = "Asia/Kolkata"
): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: timezone,
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }).format(new Date(epochMs));
  } catch {
    return new Date(epochMs).toLocaleString();
  }
}

export function sanitizePhone(phone: string): string {
  return phone.replace(/[^\d+]/g, "").trim();
}

export function getMarketplaceMeta(marketplace: MarketplaceType): {
  label: string;
  accent: string;
  badgeClass: string;
} {
  switch (marketplace) {
    case "opensea":
      return {
        label: "OpenSea",
        accent: "#2081E2",
        badgeClass: "bg-sky-500/15 text-sky-300 border-sky-500/30",
      };
    case "magiceden":
      return {
        label: "Magic Eden",
        accent: "#E42575",
        badgeClass: "bg-pink-500/15 text-pink-300 border-pink-500/30",
      };
    case "zora":
      return {
        label: "Zora",
        accent: "#A855F7",
        badgeClass: "bg-purple-500/15 text-purple-300 border-purple-500/30",
      };
    case "blur":
      return {
        label: "Blur",
        accent: "#FF8700",
        badgeClass: "bg-orange-500/15 text-orange-300 border-orange-500/30",
      };
    case "mintfun":
      return {
        label: "mint.fun",
        accent: "#10B981",
        badgeClass: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
      };
    case "highlight":
      return {
        label: "Highlight",
        accent: "#6366F1",
        badgeClass: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
      };
    case "manifold":
      return {
        label: "Manifold",
        accent: "#F59E0B",
        badgeClass: "bg-amber-500/15 text-amber-300 border-amber-500/30",
      };
    case "x":
      return {
        label: "X / Twitter",
        accent: "#94A3B8",
        badgeClass: "bg-slate-500/20 text-slate-200 border-slate-500/30",
      };
    default:
      return {
        label: "Mint Site",
        accent: "#14B8A6",
        badgeClass: "bg-teal-500/15 text-teal-300 border-teal-500/30",
      };
  }
}

export function buildReminderPlan(
  mintAt: number,
  offsets: number[],
  finalStretchSnooze: boolean,
  nowMs = Date.now()
): Array<{ offsetMinutes: number; label: string; triggerAt: number; isSnooze: boolean }> {
  const uniqueOffsets = new Set<number>(
    offsets.filter((n) => Number.isFinite(n) && n >= 0 && n <= 10080)
  );

  // Final-stretch snooze escalation ensures 5m -> 2m -> 1m -> 0m LIVE alerts!
  if (finalStretchSnooze) {
    uniqueOffsets.add(5);
    uniqueOffsets.add(2);
    uniqueOffsets.add(1);
    uniqueOffsets.add(0);
  }

  const sorted = Array.from(uniqueOffsets).sort((a, b) => b - a);
  const plan: Array<{
    offsetMinutes: number;
    label: string;
    triggerAt: number;
    isSnooze: boolean;
  }> = [];

  for (const offset of sorted) {
    const triggerAt = mintAt - offset * 60_000;
    // Skip reminders already more than 20 seconds in the past (except T-0 if mintAt is within last 30s)
    if (triggerAt < nowMs - 20_000) {
      continue;
    }
    const isFinalEscalation =
      finalStretchSnooze && !offsets.includes(offset) && offset <= 5;
    plan.push({
      offsetMinutes: offset,
      label: isFinalEscalation
        ? offset === 0
          ? "MINT LIVE!"
          : `${offset}m left (Auto-Snooze)`
        : formatOffsetLabel(offset),
      triggerAt,
      isSnooze: isFinalEscalation,
    });
  }

  // Always guarantee at least 1 reminder if mintAt is in the future
  if (plan.length === 0 && mintAt > nowMs) {
    plan.push({
      offsetMinutes: 0,
      label: "MINT LIVE!",
      triggerAt: mintAt,
      isSnooze: false,
    });
  }

  return plan;
}
