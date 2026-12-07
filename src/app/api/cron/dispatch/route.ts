import { NextResponse } from "next/server";
import { dispatchDueReminders } from "@/lib/dispatcher";

function isAuthorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || secret === "change-me-to-a-random-secret") {
    return true;
  }

  const authHeader = req.headers.get("authorization");
  if (authHeader === `Bearer ${secret}`) {
    return true;
  }

  const url = new URL(req.url);
  if (url.searchParams.get("secret") === secret) {
    return true;
  }

  return false;
}

export async function GET(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: "Unauthorized cron call" }, { status: 401 });
  }
  try {
    const origin = new URL(req.url).origin;
    const summary = await dispatchDueReminders(origin);
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Dispatch failed" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  return GET(req);
}
