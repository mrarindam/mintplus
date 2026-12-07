import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDatabase } from "@/db";
import { settings } from "@/db/schema";
import { resolveGoogleOAuthCredentials } from "@/lib/google-calendar";
import type { SettingsDTO } from "@/lib/types";

const updateSettingsSchema = z.object({
  webSoundEnabled: z.boolean().optional(),
  defaultOffsets: z.array(z.number().int().min(0).max(10080)).optional(),
  defaultFinalStretch: z.boolean().optional(),
  timezone: z.string().min(2).max(64).optional(),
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

  const oauth = resolveGoogleOAuthCredentials(row);
  const googleConnected = Boolean(
    row.googleRefreshToken.trim() ||
      (row.googleAccessToken.trim() && row.googleTokenExpiry > Date.now())
  );

  const whatsappConfigured = Boolean(
    process.env.CALLMEBOT_PHONE?.trim() &&
      process.env.CALLMEBOT_API_KEY?.trim()
  );
  const telegramConfigured = Boolean(
    process.env.TELEGRAM_BOT_TOKEN?.trim() &&
      process.env.TELEGRAM_CHAT_ID?.trim()
  );

  return {
    webSoundEnabled: row.webSoundEnabled,
    defaultOffsets: parsedOffsets,
    defaultFinalStretch: row.defaultFinalStretch,
    timezone: row.timezone,
    googleConfigured: Boolean(oauth.clientId && oauth.clientSecret),
    googleConnected,
    googleEmail: row.googleEmail,
    googleCalendarAutoSync: row.googleCalendarAutoSync,
    whatsappConfigured,
    telegramConfigured,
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

    await db
      .update(settings)
      .set({
        webSoundEnabled: d.webSoundEnabled ?? existing.webSoundEnabled,
        defaultOffsets:
          d.defaultOffsets !== undefined
            ? JSON.stringify(d.defaultOffsets)
            : existing.defaultOffsets,
        defaultFinalStretch:
          d.defaultFinalStretch ?? existing.defaultFinalStretch,
        timezone: d.timezone ?? existing.timezone,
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
