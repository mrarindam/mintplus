import { NextResponse } from "next/server";
import { z } from "zod";
import {
  checkBruteForceLockout,
  extractClientIpHash,
  recordAuthAttempt,
  verifyCredentialsConstantTime,
} from "@/lib/auth-server";
import {
  createSessionToken,
  isAuthConfigured,
  SESSION_COOKIE_NAME,
  SESSION_DURATION_SEC,
} from "@/lib/session";

const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address").max(160),
  password: z.string().trim().min(1, "Passcode is required").max(128),
});

function isSameOriginRequest(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // non-browser / same-origin fallback
  try {
    const reqUrl = new URL(req.url);
    const origUrl = new URL(origin);
    return origUrl.host === reqUrl.host;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { error: "Cross-origin login blocked." },
      { status: 403 }
    );
  }

  if (!isAuthConfigured()) {
    return NextResponse.json(
      {
        error:
          "Terminal lock is not configured on the server. Set APP_LOGIN_EMAIL and APP_PASSWORD in Vercel Environment Variables.",
      },
      { status: 503 }
    );
  }

  const ipHash = extractClientIpHash(req);

  try {
    const lock = await checkBruteForceLockout(ipHash);
    if (lock.blocked) {
      return NextResponse.json(
        {
          error: lock.reason || "Too many failed attempts. Please wait.",
          retryAfterSec: lock.retryAfterSec,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(lock.retryAfterSec),
            "Cache-Control": "no-store",
          },
        }
      );
    }

    const body = await req.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      await recordAuthAttempt(ipHash, false);
      await new Promise((r) => setTimeout(r, 700));
      return NextResponse.json(
        { error: "Invalid email or passcode." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const valid = verifyCredentialsConstantTime(
      parsed.data.email,
      parsed.data.password
    );

    if (!valid) {
      await recordAuthAttempt(ipHash, false);
      // Artificial delay slows down automated brute-force scripts
      await new Promise((r) => setTimeout(r, 900));
      return NextResponse.json(
        { error: "Invalid email or passcode." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    await recordAuthAttempt(ipHash, true);

    const token = await createSessionToken(parsed.data.email);
    const isHttps =
      req.url.startsWith("https://") ||
      req.headers.get("x-forwarded-proto") === "https";

    const res = NextResponse.json(
      { ok: true },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );

    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_DURATION_SEC,
    });

    return res;
  } catch (err) {
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? "Authentication service error."
            : "Login failed.",
      },
      { status: 500 }
    );
  }
}
