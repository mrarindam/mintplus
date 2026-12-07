import crypto from "crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDatabase } from "@/db";
import { notificationLogs, settings } from "@/db/schema";
import { sendTelegramAlert } from "@/lib/notifications/telegram";

export async function POST(req: Request) {
  try {
    const db = await ensureDatabase();
    const body = (await req.json().catch(() => ({}))) as {
      telegramBotToken?: string;
      telegramChatId?: string;
    };

    const [row] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1);

    const botToken = (body.telegramBotToken ?? row?.telegramBotToken ?? "").trim();
    const chatId = (body.telegramChatId ?? row?.telegramChatId ?? "").trim();

    const message =
      "✅ MintPulse Telegram Backup Connected!\nYour free backup NFT mint alerts are ready.";

    const res = await sendTelegramAlert({ botToken, chatId, message });

    await db.insert(notificationLogs).values({
      id: crypto.randomUUID(),
      mintId: null,
      reminderId: null,
      channel: "telegram",
      recipient: chatId || "Not configured",
      message,
      status: res.ok ? "SUCCESS" : "FAILED",
      responseDetail: res.detail,
      createdAt: Date.now(),
    });

    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        detail: err instanceof Error ? err.message : "Telegram test failed",
      },
      { status: 500 }
    );
  }
}
