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

    const waPhone = process.env.CALLMEBOT_PHONE?.trim() || "";
    const waKey = process.env.CALLMEBOT_API_KEY?.trim() || "";
    if (waPhone && waKey) {
      const wa = await sendCallMeBotWhatsApp({
        phone: waPhone,
        apiKey: waKey,
        message,
      });
      results.push({ channel: "whatsapp", ...wa });

      await db.insert(notificationLogs).values({
        id: crypto.randomUUID(),
        mintId: mint.id,
        reminderId: null,
        channel: "whatsapp",
        recipient: "Configured WhatsApp",
        message,
        status: wa.ok ? "SUCCESS" : "FAILED",
        responseDetail: wa.detail,
        createdAt: Date.now(),
      });
    }

    const tgToken = process.env.TELEGRAM_BOT_TOKEN?.trim() || "";
    const tgChat = process.env.TELEGRAM_CHAT_ID?.trim() || "";
    if (tgToken && tgChat) {
      const tg = await sendTelegramAlert({
        botToken: tgToken,
        chatId: tgChat,
        message,
        mintUrl: mint.url,
      });
      results.push({ channel: "telegram", ...tg });

      await db.insert(notificationLogs).values({
        id: crypto.randomUUID(),
        mintId: mint.id,
        reminderId: null,
        channel: "telegram",
        recipient: "Configured Telegram",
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
            "Optional WhatsApp/Telegram env variables are not configured. Set CALLMEBOT_* or TELEGRAM_* in .env.local / Vercel Env Vars.",
        },
        { status: 400 }
      );
    }

    const anyOk = results.some((r) => r.ok);
    return NextResponse.json(
      { ok: anyOk, results },
      { status: anyOk ? 200 : 502 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Test alert failed" },
      { status: 500 }
    );
  }
}
