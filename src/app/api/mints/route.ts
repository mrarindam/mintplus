import crypto from "crypto";
import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { z } from "zod";
import { ensureDatabase } from "@/db";
import { nftMints, reminders, settings } from "@/db/schema";
import { syncMintToGoogleCalendar } from "@/lib/google-calendar";
import { buildReminderPlan } from "@/lib/utils";
import type { NftMintDTO, ReminderDTO } from "@/lib/types";

const createMintSchema = z.object({
  title: z.string().trim().min(1, "Title is required").max(120),
  url: z.string().trim().url("Please enter a valid http(s) URL"),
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
    .default("custom"),
  imageUrl: z.string().url().nullable().optional().or(z.literal("")),
  chain: z
    .enum(["ETH", "SOL", "BASE", "POLYGON", "ARB", "BTC", "MONAD", "ROBINHOOD"])
    .default("ETH"),
  mintPrice: z.string().trim().max(40).nullable().optional(),
  mintStage: z.enum(["PUBLIC", "WL", "FCFS", "GTD"]).default("PUBLIC"),
  mintAt: z.number().int().positive("Mint timestamp is required"),
  offsets: z
    .array(z.number().int().min(0).max(10080))
    .default([30, 10, 5, 1, 0]),
  finalStretchSnooze: z.boolean().default(true),
  notes: z.string().trim().max(500).nullable().optional(),
});

export async function GET() {
  try {
    const db = await ensureDatabase();
    const allMints = await db
      .select()
      .from(nftMints)
      .orderBy(asc(nftMints.mintAt));

    const allReminders = await db
      .select()
      .from(reminders)
      .orderBy(asc(reminders.triggerAt));

    const remByMint = new Map<string, ReminderDTO[]>();
    for (const r of allReminders) {
      const list = remByMint.get(r.mintId) ?? [];
      list.push(r as ReminderDTO);
      remByMint.set(r.mintId, list);
    }

    const hydrated: NftMintDTO[] = allMints.map((m) => ({
      ...(m as Omit<NftMintDTO, "reminders">),
      reminders: remByMint.get(m.id) ?? [],
    }));

    return NextResponse.json({ mints: hydrated });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load mints" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const db = await ensureDatabase();
    const body = await req.json();
    const parsed = createMintSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid mint data" },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const now = Date.now();
    const mintId = crypto.randomUUID();
    const initialStatus = data.mintAt <= now ? "LIVE" : "UPCOMING";

    const newMint = {
      id: mintId,
      title: data.title,
      url: data.url,
      marketplace: data.marketplace,
      imageUrl: data.imageUrl ? data.imageUrl : null,
      chain: data.chain,
      mintPrice: data.mintPrice || null,
      mintStage: data.mintStage,
      mintAt: data.mintAt,
      finalStretchSnooze: data.finalStretchSnooze,
      notes: data.notes || null,
      status: initialStatus,
      googleEventId: null as string | null,
      createdAt: now,
      updatedAt: now,
    };

    await db.insert(nftMints).values(newMint);

    const plan = buildReminderPlan(
      data.mintAt,
      data.offsets,
      data.finalStretchSnooze,
      now
    );

    const insertedReminders: ReminderDTO[] = [];
    for (const item of plan) {
      const row = {
        id: crypto.randomUUID(),
        mintId,
        offsetMinutes: item.offsetMinutes,
        label: item.label,
        triggerAt: item.triggerAt,
        isSnooze: item.isSnooze,
        status: "PENDING" as const,
        sentAt: null,
        errorMessage: null,
        googleEventId: null,
        createdAt: now,
      };
      await db.insert(reminders).values(row);
      insertedReminders.push(row);
    }

    // Auto-sync to Google Calendar if connected & enabled
    let calendarSync: { ok: boolean; detail: string } | null = null;
    const [userSettings] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1);

    if (
      userSettings?.googleCalendarAutoSync &&
      (userSettings.googleRefreshToken || userSettings.googleAccessToken)
    ) {
      const res = await syncMintToGoogleCalendar(mintId);
      calendarSync = { ok: res.ok, detail: res.detail };
      if (res.ok && res.googleEventId) {
        newMint.googleEventId = res.googleEventId;
      }
    }

    const hydrated: NftMintDTO = {
      ...(newMint as Omit<NftMintDTO, "reminders">),
      reminders: insertedReminders.sort((a, b) => a.triggerAt - b.triggerAt),
    };

    return NextResponse.json({ mint: hydrated, calendarSync }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create mint" },
      { status: 500 }
    );
  }
}
