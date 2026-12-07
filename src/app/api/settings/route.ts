import crypto from "crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDatabase, getDatabaseUrl } from "@/db";
import { settings } from "@/db/schema";
import { resolveGoogleOAuthCredentials } from "@/lib/google-calendar";
import type { SettingsDTO } from "@/lib/types";

const updateSettingsSchema = z.object({
  whatsappEnabled: z.boolean().optional(),
  whatsappPhone: z.string().max(32).optional(),
  callmebotApiKey: z.string().max(120).optional(),
  telegramEnabled: z.boolean().optional(),
  telegramBotToken: z.string().max(150).optional(),
  telegramChatId: z.string().max(64).optional(),
  webSoundEnabled: z.boolean().optional(),
  defaultOffsets: z.array(z.number().int().min(0).max(10080)).optional(),
  defaultFinalStretch: z.boolean().optional(),
  timezone: z.string().min(2).max(64).optional(),
  regenerateCalendarToken: z.boolean().optional(),
  googleClientId: z.string().max(240).optional(),
  googleClientSecret: z.string().max(240).optional(),
  googleCalendarAutoSync: z.boolean().optional(),
});

function toSettingsDTO(row: typeof settings.$inferSelect): SettingsDTO {
  let parsedOffsets = [30, 10, 5, 1, 0];
  try {
    const arr = JSON.parse(row.defaultOffsets);
    if (Array.isArray(arr)) {
      parsedOffsets = arr.filter((n) => typeof n === "number");
    }
  } catch {
    // keep default
  }

  const { isEphemeral } = getDatabaseUrl();
  const oauth = resolveGoogleOAuthCredentials(row);
  const googleConnected = Boolean(
    row.googleRefreshToken.trim() ||
      (row.googleAccessToken.trim() && row.googleTokenExpiry > Date.now())
  );

  return {
    whatsappEnabled: row.whatsappEnabled,
    whatsappPhone: row.whatsappPhone,
    callmebotApiKey: row.callmebotApiKey,
    telegramEnabled: row.telegramEnabled,
    telegramBotToken: row.telegramBotToken,
    telegramChatId: row.telegramChatId,
    webSoundEnabled: row.webSoundEnabled,
    defaultOffsets: parsedOffsets,
    defaultFinalStretch: row.defaultFinalStretch,
    calendarFeedToken: row.calendarFeedToken,
    timezone: row.timezone,
    isEphemeralDb: isEphemeral,
    cronProtected: Boolean(process.env.CRON_SECRET?.trim()),
    googleClientId: oauth.clientId,
    googleClientSecretConfigured: Boolean(oauth.clientSecret),
    googleEnvConfigured: oauth.fromEnv,
    googleConnected,
    googleEmail: row.googleEmail,
    googleCalendarAutoSync: row.googleCalendarAutoSync,
  };
}

export async function GET() {
  try {
    const db = await ensureDatabase();
    const [row] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1);

    if (!row) {
      return NextResponse.json(
        { error: "Settings not initialized" },
        { status: 500 }
      );
    }

    return NextResponse.json({ settings: toSettingsDTO(row) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load settings" },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const db = await ensureDatabase();
    const [existing] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1);

    if (!existing) {
      return NextResponse.json(
        { error: "Settings not initialized" },
        { status: 500 }
      );
    }

    const body = await req.json();
    const parsed = updateSettingsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid settings payload" },
        { status: 400 }
      );
    }

    const d = parsed.data;
    const nextToken = d.regenerateCalendarToken
      ? crypto.randomBytes(16).toString("hex")
      : existing.calendarFeedToken;

    await db
      .update(settings)
      .set({
        whatsappEnabled: d.whatsappEnabled ?? existing.whatsappEnabled,
        whatsappPhone:
          d.whatsappPhone !== undefined
            ? d.whatsappPhone.trim()
            : existing.whatsappPhone,
        callmebotApiKey:
          d.callmebotApiKey !== undefined
            ? d.callmebotApiKey.trim()
            : existing.callmebotApiKey,
        telegramEnabled: d.telegramEnabled ?? existing.telegramEnabled,
        telegramBotToken:
          d.telegramBotToken !== undefined
            ? d.telegramBotToken.trim()
            : existing.telegramBotToken,
        telegramChatId:
          d.telegramChatId !== undefined
            ? d.telegramChatId.trim()
            : existing.telegramChatId,
        webSoundEnabled: d.webSoundEnabled ?? existing.webSoundEnabled,
        defaultOffsets:
          d.defaultOffsets !== undefined
            ? JSON.stringify(d.defaultOffsets)
            : existing.defaultOffsets,
        defaultFinalStretch:
          d.defaultFinalStretch ?? existing.defaultFinalStretch,
        timezone: d.timezone ?? existing.timezone,
        calendarFeedToken: nextToken,
        googleClientId:
          d.googleClientId !== undefined
            ? d.googleClientId.trim()
            : existing.googleClientId,
        // Only overwrite secret if user entered a non-empty value
        googleClientSecret:
          d.googleClientSecret !== undefined &&
          d.googleClientSecret.trim().length > 0
            ? d.googleClientSecret.trim()
            : existing.googleClientSecret,
        googleCalendarAutoSync:
          d.googleCalendarAutoSync ?? existing.googleCalendarAutoSync,
        updatedAt: Date.now(),
      })
      .where(eq(settings.id, 1));

    const [updated] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1);

    return NextResponse.json({ settings: toSettingsDTO(updated) });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save settings" },
      { status: 500 }
    );
  }
}
