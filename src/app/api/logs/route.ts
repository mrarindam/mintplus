import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { ensureDatabase } from "@/db";
import { notificationLogs } from "@/db/schema";

export async function GET() {
  try {
    const db = await ensureDatabase();
    const logs = await db
      .select()
      .from(notificationLogs)
      .orderBy(desc(notificationLogs.createdAt))
      .limit(60);

    return NextResponse.json({ logs });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load logs" },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    const db = await ensureDatabase();
    await db.delete(notificationLogs);
    return NextResponse.json({ cleared: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to clear logs" },
      { status: 500 }
    );
  }
}
