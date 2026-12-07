import crypto from "crypto";
import { and, eq, lte } from "drizzle-orm";
import { ensureDatabase } from "@/db";
import { nftMints, notificationLogs, reminders, settings } from "@/db/schema";
import { sendCallMeBotWhatsApp } from "./notifications/whatsapp";
import { sendTelegramAlert } from "./notifications/telegram";
import { formatCountdownParts, formatReadableDateTime } from "./utils";
import type { DispatchSummary } from "./types";

export function formatMintAlertMessage(params: {
  title: string;
  url: string;
  chain: string;
  mintStage: string;
  mintPrice: string | null;
  mintAt: number;
  label: string;
  timezone: string;
  mintId: string;
  notes?: string | null;
  appBaseUrl?: string;
}): string {
  const diffMs = params.mintAt - Date.now();
  const countdown = formatCountdownParts(diffMs);
  const readableTime = formatReadableDateTime(params.mintAt, params.timezone);
  const headline =
    diffMs <= 60_000
      ? `🚨 *MINT LIVE / FINAL MINUTE!*`
      : `🔥 *NFT MINT REMINDER (${params.label})*`;

  const lines = [
    headline,
    ``,
    `🎨 *NFT:* ${params.title}`,
    `⛓️ *Chain:* ${params.chain} | *Stage:* ${params.mintStage}${params.mintPrice ? ` | *Price:* ${params.mintPrice}` : ""}`,
    `⏰ *Mint Time:* ${readableTime}`,
    `⏳ *Starts in:* ${countdown.isPast ? "LIVE NOW!" : countdown.compact}`,
    params.notes ? `📝 *Note:* ${params.notes}` : null,
    ``,
    `🔗 *Mint Link:*`,
    params.url,
  ].filter((line) => line !== null);

  if (params.appBaseUrl && !params.appBaseUrl.includes("localhost")) {
    lines.push(``);
    lines.push(`💤 *Snooze 1m / Dashboard:*`);
    lines.push(`${params.appBaseUrl.replace(/\/$/, "")}/?snooze=${params.mintId}`);
  }

  return lines.join("\n");
}

export async function dispatchDueReminders(
  appBaseUrl?: string
): Promise<DispatchSummary> {
  const db = await ensureDatabase();
  const now = Date.now();
  const lookaheadMs = 30_000; // 30s buffer so 1-minute crons fire right on time

  // 1. Auto-transition UPCOMING mints whose mintAt has passed to LIVE
  await db
    .update(nftMints)
    .set({ status: "LIVE", updatedAt: now })
    .where(and(eq(nftMints.status, "UPCOMING"), lte(nftMints.mintAt, now)));

  // 2. Fetch user notification settings
  const [userSettings] = await db
    .select()
    .from(settings)
    .where(eq(settings.id, 1))
    .limit(1);

  // 3. Find all PENDING reminders due now (or within 30s)
  const dueReminders = await db
    .select({
      reminder: reminders,
      mint: nftMints,
    })
    .from(reminders)
    .innerJoin(nftMints, eq(reminders.mintId, nftMints.id))
    .where(
      and(
        eq(reminders.status, "PENDING"),
        lte(reminders.triggerAt, now + lookaheadMs)
      )
    );

  const summary: DispatchSummary = {
    checkedAt: now,
    dueCount: dueReminders.length,
    sentCount: 0,
    failedCount: 0,
    triggeredAlerts: [],
  };

  if (dueReminders.length === 0) {
    return summary;
  }

  const baseUrl =
    appBaseUrl || process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

  for (const { reminder, mint } of dueReminders) {
    // Skip archived or already-minted items cleanly
    if (mint.status === "MINTED" || mint.status === "ARCHIVED") {
      await db
        .update(reminders)
        .set({ status: "CANCELLED" })
        .where(eq(reminders.id, reminder.id));
      continue;
    }

    // Optimistic lock: mark SENT/processing only if still PENDING to avoid duplicate sends from overlapping ticks
    const claimed = await db
      .update(reminders)
      .set({ status: "SENT", sentAt: now })
      .where(and(eq(reminders.id, reminder.id), eq(reminders.status, "PENDING")))
      .returning({ id: reminders.id });

    if (claimed.length === 0) {
      continue;
    }

    const message = formatMintAlertMessage({
      title: mint.title,
      url: mint.url,
      chain: mint.chain,
      mintStage: mint.mintStage,
      mintPrice: mint.mintPrice,
      mintAt: mint.mintAt,
      label: reminder.label,
      timezone: userSettings?.timezone || "Asia/Kolkata",
      mintId: mint.id,
      notes: mint.notes,
      appBaseUrl: baseUrl,
    });

    let whatsappStatus = "SKIPPED";
    let telegramStatus = "SKIPPED";
    const errors: string[] = [];

    // WhatsApp via CallMeBot (100% Free)
    if (
      userSettings?.whatsappEnabled &&
      userSettings.whatsappPhone.trim() &&
      userSettings.callmebotApiKey.trim()
    ) {
      const wa = await sendCallMeBotWhatsApp({
        phone: userSettings.whatsappPhone,
        apiKey: userSettings.callmebotApiKey,
        message,
      });
      whatsappStatus = wa.ok ? "SUCCESS" : "FAILED";
      if (!wa.ok) errors.push(`WhatsApp: ${wa.detail}`);

      await db.insert(notificationLogs).values({
        id: crypto.randomUUID(),
        mintId: mint.id,
        reminderId: reminder.id,
        channel: "whatsapp",
        recipient: userSettings.whatsappPhone,
        message,
        status: wa.ok ? "SUCCESS" : "FAILED",
        responseDetail: wa.detail,
        createdAt: Date.now(),
      });
    } else if (userSettings?.whatsappEnabled) {
      whatsappStatus = "UNCONFIGURED";
      await db.insert(notificationLogs).values({
        id: crypto.randomUUID(),
        mintId: mint.id,
        reminderId: reminder.id,
        channel: "whatsapp",
        recipient: "Not configured",
        message,
        status: "SKIPPED",
        responseDetail:
          "Add your WhatsApp phone + free CallMeBot API key in Settings to enable WhatsApp delivery.",
        createdAt: Date.now(),
      });
    }

    // Optional Free Telegram Backup
    if (
      userSettings?.telegramEnabled &&
      userSettings.telegramBotToken.trim() &&
      userSettings.telegramChatId.trim()
    ) {
      const tg = await sendTelegramAlert({
        botToken: userSettings.telegramBotToken,
        chatId: userSettings.telegramChatId,
        message,
        mintUrl: mint.url,
      });
      telegramStatus = tg.ok ? "SUCCESS" : "FAILED";
      if (!tg.ok) errors.push(`Telegram: ${tg.detail}`);

      await db.insert(notificationLogs).values({
        id: crypto.randomUUID(),
        mintId: mint.id,
        reminderId: reminder.id,
        channel: "telegram",
        recipient: userSettings.telegramChatId,
        message,
        status: tg.ok ? "SUCCESS" : "FAILED",
        responseDetail: tg.detail,
        createdAt: Date.now(),
      });
    }

    // Always record a web/dashboard log if no external provider fired
    if (whatsappStatus !== "SUCCESS" && telegramStatus !== "SUCCESS") {
      await db.insert(notificationLogs).values({
        id: crypto.randomUUID(),
        mintId: mint.id,
        reminderId: reminder.id,
        channel: "web",
        recipient: "MintPulse Dashboard",
        message,
        status: "SUCCESS",
        responseDetail: "Triggered on live dashboard",
        createdAt: Date.now(),
      });
    }

    const hadHardFailure =
      errors.length > 0 &&
      whatsappStatus !== "SUCCESS" &&
      telegramStatus !== "SUCCESS";

    if (hadHardFailure) {
      await db
        .update(reminders)
        .set({
          status: "FAILED",
          errorMessage: errors.join(" | "),
        })
        .where(eq(reminders.id, reminder.id));
      summary.failedCount += 1;
    } else {
      summary.sentCount += 1;
    }

    summary.triggeredAlerts.push({
      reminderId: reminder.id,
      mintId: mint.id,
      mintTitle: mint.title,
      mintUrl: mint.url,
      label: reminder.label,
      mintAt: mint.mintAt,
      whatsappStatus,
      telegramStatus,
    });
  }

  return summary;
}
