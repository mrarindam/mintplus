import { NextResponse } from "next/server";
import { and, ne } from "drizzle-orm";
import { ensureDatabase } from "@/db";
import { nftMints } from "@/db/schema";
import { syncMintToGoogleCalendar } from "@/lib/google-calendar";

export async function POST() {
  try {
    const db = await ensureDatabase();
    const activeMints = await db
      .select()
      .from(nftMints)
      .where(and(ne(nftMints.status, "MINTED"), ne(nftMints.status, "ARCHIVED")));

    let synced = 0;
    let failed = 0;
    const errors: string[] = [];

    for (const mint of activeMints) {
      const res = await syncMintToGoogleCalendar(mint.id);
      if (res.ok) synced += 1;
      else {
        failed += 1;
        errors.push(`${mint.title}: ${res.detail}`);
      }
    }

    return NextResponse.json({
      ok: failed === 0,
      total: activeMints.length,
      synced,
      failed,
      errors,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Bulk sync failed" },
      { status: 500 }
    );
  }
}
