import { NextResponse } from "next/server";
import { asc, eq } from "drizzle-orm";
import { ensureDatabase } from "@/db";
import { nftMints, reminders } from "@/db/schema";
import { buildSingleMintIcs } from "@/lib/calendar";

export async function GET(
  _req: Request,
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

    const mintReminders = await db
      .select()
      .from(reminders)
      .where(eq(reminders.mintId, id))
      .orderBy(asc(reminders.triggerAt));

    const ics = buildSingleMintIcs(mint, mintReminders);
    const safeFilename =
      mint.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 48) || "nft-mint";

    return new NextResponse(ics, {
      status: 200,
      headers: {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": `attachment; filename="${safeFilename}.ics"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to build .ics" },
      { status: 500 }
    );
  }
}
