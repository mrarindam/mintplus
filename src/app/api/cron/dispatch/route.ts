import crypto from "crypto";
import { NextResponse } from "next/server";
import { dispatchDueReminders } from "@/lib/dispatcher";

function safeCompare(a: string, b: string): boolean {
  const ha = crypto.createHash("sha256").update(a, "utf8").digest();
  const hb = crypto.createHash("sha256").update(b, "utf8").digest();
  return crypto.timingSafeEqual(ha, hb);
}

function isAuthorizedCron(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  // Fail-closed: never allow open unauthenticated cron execution
  if (!secret || secret === "change-me-to-a-random-secret" || secret.length < 8) {
    return false;
  }

  const authHeader = req.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    const provided = authHeader.slice("Bearer ".length).trim();
    if (safeCompare(provided, secret)) return true;
  }

  const url = new URL(req.url);
  const querySecret = url.searchParams.get("secret")?.trim();
  if (querySecret && safeCompare(querySecret, secret)) {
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
