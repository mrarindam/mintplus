import crypto from "crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDatabase } from "@/db";
import { nftMints, notificationLogs, settings } from "@/db/schema";
import { formatMintAlertMessage } from "@/lib/dispatcher";
import { sendCallMeBotWhatsApp } from "@/lib/notifications/whatsapp";
import { sendTelegramAlert } from "@/lib/notifications/telegram";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = await ensureDatabase();

    const [mint] = await db
      .select()
      .from(nftMints)
      .where(eq(nftMints.id, id))
      .limit(1);

    if (!mint) {
      return NextResponse.json({ error: "Mint not found" }, { status: 404 });
    }

    const [userSettings] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1);

    const origin = new URL(req.url).origin;
    const message = formatMintAlertMessage({
      title: mint.title,
      url: mint.url,
      chain: mint.chain,
      mintStage: mint.mintStage,
      mintPrice: mint.mintPrice,
      mintAt: mint.mintAt,
      label: "Manual Test Ping",
      timezone: userSettings?.timezone || "Asia/Kolkata",
      mintId: mint.id,
      notes: mint.notes,
      appBaseUrl: origin,
    });

    const results: Array<{ channel: string; ok: boolean; detail: string }> = [];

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
      results.push({ channel: "whatsapp", ...wa });

      await db.insert(notificationLogs).values({
        id: crypto.randomUUID(),
        mintId: mint.id,
        reminderId: null,
        channel: "whatsapp",
        recipient: userSettings.whatsappPhone,
        message,
        status: wa.ok ? "SUCCESS" : "FAILED",
        responseDetail: wa.detail,
        createdAt: Date.now(),
      });
    }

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
      results.push({ channel: "telegram", ...tg });

      await db.insert(notificationLogs).values({
        id: crypto.randomUUID(),
        mintId: mint.id,
        reminderId: null,
        channel: "telegram",
        recipient: userSettings.telegramChatId,
        message,
        status: tg.ok ? "SUCCESS" : "FAILED",
        responseDetail: tg.detail,
        createdAt: Date.now(),
      });
    }

    if (results.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error:
            "WhatsApp (CallMeBot) is not configured yet. Open 'Setup WhatsApp (Free)' to add your Phone + Free CallMeBot API Key!",
          previewMessage: message,
        },
        { status: 400 }
      );
    }

    const anyOk = results.some((r) => r.ok);
    return NextResponse.json(
      { ok: anyOk, results, previewMessage: message },
      { status: anyOk ? 200 : 502 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Test alert failed" },
      { status: 500 }
    );
  }
}
