import { NextResponse } from "next/server";
import { dispatchDueReminders } from "@/lib/dispatcher";

/**
 * In-app live heartbeat endpoint called by the open MintPulse dashboard
 * every 20 seconds so local testing and active browser sessions fire alerts immediately.
 */
export async function POST(req: Request) {
  try {
    const origin = new URL(req.url).origin;
    const summary = await dispatchDueReminders(origin);
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Tick failed" },
      { status: 500 }
    );
  }
}
