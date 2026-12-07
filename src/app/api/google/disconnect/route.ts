import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDatabase } from "@/db";
import { settings } from "@/db/schema";

export async function POST() {
  try {
    const db = await ensureDatabase();
    await db
      .update(settings)
      .set({
        googleAccessToken: "",
        googleRefreshToken: "",
        googleTokenExpiry: 0,
        googleEmail: "",
        updatedAt: Date.now(),
      })
      .where(eq(settings.id, 1));

    return NextResponse.json({ disconnected: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to disconnect" },
      { status: 500 }
    );
  }
}
