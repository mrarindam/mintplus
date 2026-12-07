import crypto from "crypto";
import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDatabase } from "@/db";
import { nftMints, reminders, settings } from "@/db/schema";
import {
  deleteEventFromGoogleCalendar,
  syncMintToGoogleCalendar,
} from "@/lib/google-calendar";
import { buildReminderPlan } from "@/lib/utils";
import type { NftMintDTO, ReminderDTO } from "@/lib/types";

const patchSchema = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  url: z.string().trim().url().optional(),
  marketplace: z
    .enum([
      "opensea",
      "magiceden",
      "zora",
      "blur",
      "mintfun",
      "highlight",
      "manifold",
      "x",
      "custom",
    ])
    .optional(),
  imageUrl: z.string().url().nullable().optional().or(z.literal("")),
  chain: z
    .enum(["ETH", "SOL", "BASE", "POLYGON", "ARB", "BTC", "MONAD", "ROBINHOOD"])
    .optional(),
  mintPrice: z.string().trim().max(40).nullable().optional(),
  mintStage: z.enum(["PUBLIC", "WL", "FCFS", "GTD"]).optional(),
  mintAt: z.number().int().positive().optional(),
  offsets: z.array(z.number().int().min(0).max(10080)).optional(),
  finalStretchSnooze: z.boolean().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  status: z.enum(["UPCOMING", "LIVE", "MINTED", "ARCHIVED"]).optional(),
});

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = await ensureDatabase();

    const [existing] = await db
      .select()
      .from(nftMints)
      .where(eq(nftMints.id, id))
      .limit(1);

    if (!existing) {
      return NextResponse.json({ error: "Mint not found" }, { status: 404 });
    }

    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid update payload" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const now = Date.now();
    const nextMintAt = data.mintAt ?? existing.mintAt;
    const nextFinalStretch =
      data.finalStretchSnooze ?? existing.finalStretchSnooze;

    let nextStatus = data.status ?? existing.status;
    if (data.mintAt && !data.status) {
      nextStatus = data.mintAt <= now ? "LIVE" : "UPCOMING";
    }

    await db
      .update(nftMints)
      .set({
        title: data.title ?? existing.title,
        url: data.url ?? existing.url,
        marketplace: data.marketplace ?? existing.marketplace,
        imageUrl:
          data.imageUrl !== undefined
            ? data.imageUrl || null
            : existing.imageUrl,
        chain: data.chain ?? existing.chain,
        mintPrice:
          data.mintPrice !== undefined ? data.mintPrice : existing.mintPrice,
        mintStage: data.mintStage ?? existing.mintStage,
        mintAt: nextMintAt,
        finalStretchSnooze: nextFinalStretch,
        notes: data.notes !== undefined ? data.notes : existing.notes,
        status: nextStatus,
        updatedAt: now,
      })
      .where(eq(nftMints.id, id));

    const [userSettings] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1);

    const gcalActive = Boolean(
      userSettings?.googleCalendarAutoSync &&
        (userSettings.googleRefreshToken || userSettings.googleAccessToken)
    );

    if (nextStatus === "MINTED" || nextStatus === "ARCHIVED") {
      await db
        .update(reminders)
        .set({ status: "CANCELLED" })
        .where(and(eq(reminders.mintId, id), eq(reminders.status, "PENDING")));

      if (existing.googleEventId && gcalActive) {
        await deleteEventFromGoogleCalendar(existing.googleEventId);
        await db
          .update(nftMints)
          .set({ googleEventId: null })
          .where(eq(nftMints.id, id));
      }
    } else {
      const wasInactive =
        existing.status === "MINTED" || existing.status === "ARCHIVED";

      if (
        wasInactive ||
        data.mintAt !== undefined ||
        data.offsets !== undefined ||
        data.finalStretchSnooze !== undefined
      ) {
        const currentReminders = await db
          .select()
          .from(reminders)
          .where(eq(reminders.mintId, id));

        const baseOffsets =
          data.offsets ??
          Array.from(
            new Set(
              currentReminders
                .filter((r) => r.offsetMinutes >= 0)
                .map((r) => r.offsetMinutes)
            )
          );

        await db
          .delete(reminders)
          .where(
            and(
              eq(reminders.mintId, id),
              wasInactive ? eq(reminders.status, "CANCELLED") : eq(reminders.status, "PENDING")
            )
          );

        const plan = buildReminderPlan(
          nextMintAt,
          baseOffsets.length > 0 ? baseOffsets : [30, 10, 5, 1, 0],
          nextFinalStretch,
          now
        );

        for (const item of plan) {
          await db.insert(reminders).values({
            id: crypto.randomUUID(),
            mintId: id,
            offsetMinutes: item.offsetMinutes,
            label: item.label,
            triggerAt: item.triggerAt,
            isSnooze: item.isSnooze,
            status: "PENDING",
            sentAt: null,
            errorMessage: null,
            googleEventId: null,
            createdAt: now,
          });
        }
      }

      if (gcalActive) {
        await syncMintToGoogleCalendar(id);
      }
    }

    const [updatedMint] = await db
      .select()
      .from(nftMints)
      .where(eq(nftMints.id, id))
      .limit(1);

    const mintReminders = await db
      .select()
      .from(reminders)
      .where(eq(reminders.mintId, id))
      .orderBy(asc(reminders.triggerAt));

    const hydrated: NftMintDTO = {
      ...(updatedMint as Omit<NftMintDTO, "reminders">),
      reminders: mintReminders as ReminderDTO[],
    };

    return NextResponse.json({ mint: hydrated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to update mint" },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const db = await ensureDatabase();

    const [existing] = await db
      .select()
      .from(nftMints)
      .where(eq(nftMints.id, id))
      .limit(1);

    const mintReminders = await db
      .select()
      .from(reminders)
      .where(eq(reminders.mintId, id));

    if (existing?.googleEventId) {
      await deleteEventFromGoogleCalendar(existing.googleEventId);
    }
    for (const r of mintReminders) {
      if (r.googleEventId) {
        await deleteEventFromGoogleCalendar(r.googleEventId);
      }
    }

    await db.delete(reminders).where(eq(reminders.mintId, id));
    await db.delete(nftMints).where(eq(nftMints.id, id));

    return NextResponse.json({ deleted: true, id });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete mint" },
      { status: 500 }
    );
  }
}
