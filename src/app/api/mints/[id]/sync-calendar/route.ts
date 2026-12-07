import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { ensureDatabase } from "@/db";
import { nftMints, reminders } from "@/db/schema";
import { syncMintToGoogleCalendar } from "@/lib/google-calendar";
import type { NftMintDTO, ReminderDTO } from "@/lib/types";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const result = await syncMintToGoogleCalendar(id);

    const db = await ensureDatabase();
    const [mint] = await db
      .select()
      .from(nftMints)
      .where(eq(nftMints.id, id))
      .limit(1);

    const mintReminders = mint
      ? await db
          .select()
          .from(reminders)
          .where(eq(reminders.mintId, id))
          .orderBy(asc(reminders.triggerAt))
      : [];

    const hydrated: NftMintDTO | null = mint
      ? {
          ...(mint as Omit<NftMintDTO, "reminders">),
          reminders: mintReminders as ReminderDTO[],
        }
      : null;

    return NextResponse.json(
      { ...result, mint: hydrated },
      { status: result.ok ? 200 : 400 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        detail: err instanceof Error ? err.message : "Sync failed",
      },
      { status: 500 }
    );
  }
}
