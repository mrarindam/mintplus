import crypto from "crypto";
import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDatabase } from "@/db";
import { nftMints, reminders, settings } from "@/db/schema";
import { createGoogleCalendarSnoozeEvent } from "@/lib/google-calendar";
import type { NftMintDTO, ReminderDTO } from "@/lib/types";

const snoozeSchema = z.object({
  mode: z.enum(["relative", "before_mint"]).default("relative"),
  minutes: z.number().min(1).max(120),
});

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

    const body = await req.json();
    const parsed = snoozeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid snooze minutes" },
        { status: 400 }
      );
    }

    const now = Date.now();
    const { mode, minutes } = parsed.data;
    let triggerAt: number;
    let label: string;
    let offsetMinutes: number;

    if (mode === "before_mint") {
      triggerAt = mint.mintAt - minutes * 60_000;
      if (triggerAt <= now + 5_000) {
        return NextResponse.json(
          {
            error: `Mint is less than ${minutes} min away — use "+1 min Snooze" instead!`,
          },
          { status: 400 }
        );
      }
      offsetMinutes = minutes;
      label = `Final Snooze (${minutes}m left)`;
    } else {
      triggerAt = now + minutes * 60_000;
      offsetMinutes = -1;
      label = `Snoozed (+${minutes}m)`;
    }

    const reminderId = crypto.randomUUID();
    const newReminder: ReminderDTO = {
      id: reminderId,
      mintId: id,
      offsetMinutes,
      label,
      triggerAt,
      isSnooze: true,
      status: "PENDING",
      sentAt: null,
      errorMessage: null,
      googleEventId: null,
      createdAt: now,
    };

    await db.insert(reminders).values(newReminder);

    // Ensure mint stays active if snoozed
    if (mint.status === "MINTED" || mint.status === "ARCHIVED") {
      await db
        .update(nftMints)
        .set({
          status: mint.mintAt <= now ? "LIVE" : "UPCOMING",
          updatedAt: now,
        })
        .where(eq(nftMints.id, id));
    }

    // Push instant snooze popup directly to Google Calendar if connected!
    let calendarSynced = false;
    const [userSettings] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1);

    if (
      userSettings?.googleCalendarAutoSync &&
      (userSettings.googleRefreshToken || userSettings.googleAccessToken)
    ) {
      const gRes = await createGoogleCalendarSnoozeEvent({
        mint,
        reminderId,
        triggerAt,
        label,
      });
      if (gRes.ok && gRes.googleEventId) {
        calendarSynced = true;
        newReminder.googleEventId = gRes.googleEventId;
      }
    }

    const allReminders = await db
      .select()
      .from(reminders)
      .where(eq(reminders.mintId, id))
      .orderBy(asc(reminders.triggerAt));

    const [updatedMint] = await db
      .select()
      .from(nftMints)
      .where(eq(nftMints.id, id))
      .limit(1);

    const hydrated: NftMintDTO = {
      ...(updatedMint as Omit<NftMintDTO, "reminders">),
      reminders: allReminders as ReminderDTO[],
    };

    return NextResponse.json({
      reminder: newReminder,
      mint: hydrated,
      calendarSynced,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to snooze" },
      { status: 500 }
    );
  }
}
