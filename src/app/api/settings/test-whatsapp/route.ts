import crypto from "crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDatabase } from "@/db";
import { notificationLogs, settings } from "@/db/schema";
import { sendCallMeBotWhatsApp } from "@/lib/notifications/whatsapp";

export async function POST(req: Request) {
  try {
    const db = await ensureDatabase();
    const body = (await req.json().catch(() => ({}))) as {
      whatsappPhone?: string;
      callmebotApiKey?: string;
    };

    const [row] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1);

    const phone = (body.whatsappPhone ?? row?.whatsappPhone ?? "").trim();
    const apiKey = (body.callmebotApiKey ?? row?.callmebotApiKey ?? "").trim();

    const message = [
      `✅ *MintPulse Connected!*`,
      ``,
      `Your 100% FREE WhatsApp NFT Mint Reminder Bot is active and ready.`,
      `You will receive clickable mint links, pre-mint warnings, and 1-minute final snooze alerts right here! 🚀`,
    ].join("\n");

    const res = await sendCallMeBotWhatsApp({ phone, apiKey, message });

    await db.insert(notificationLogs).values({
      id: crypto.randomUUID(),
      mintId: null,
      reminderId: null,
      channel: "whatsapp",
      recipient: phone || "Not configured",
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
        detail: err instanceof Error ? err.message : "Failed to send test alert",
      },
      { status: 500 }
    );
  }
}
