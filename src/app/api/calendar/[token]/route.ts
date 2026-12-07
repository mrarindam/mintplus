import { NextResponse } from "next/server";
import { asc, eq, ne } from "drizzle-orm";
import { ensureDatabase } from "@/db";
import { nftMints, reminders, settings } from "@/db/schema";
import { buildCalendarFeedIcs } from "@/lib/calendar";

export async function GET(
  _req: Request,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token: rawToken } = await context.params;
    const token = rawToken.replace(/\.ics$/i, "").trim();
    const db = await ensureDatabase();

    const [userSettings] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1);

    if (!userSettings || userSettings.calendarFeedToken !== token) {
      return new NextResponse("Invalid calendar feed token", { status: 404 });
    }

    const activeMints = await db
      .select()
      .from(nftMints)
      .where(ne(nftMints.status, "ARCHIVED"))
      .orderBy(asc(nftMints.mintAt));

    const allReminders = await db
      .select()
      .from(reminders)
      .orderBy(asc(reminders.triggerAt));

    const remMap = new Map<string, typeof allReminders>();
    for (const r of allReminders) {
      const list = remMap.get(r.mintId) ?? [];
      list.push(r);
      remMap.set(r.mintId, list);
    }

    const ics = buildCalendarFeedIcs(
      activeMints.map((mint) => ({
        mint,
        reminders: remMap.get(mint.id) ?? [],
      }))
    );

    return new NextResponse(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="mintpulse-mints.ics"',
        "Cache-Control": "no-cache, no-store, must-revalidate",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate feed" },
      { status: 500 }
    );
  }
}
