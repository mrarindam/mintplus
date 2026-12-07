import crypto from "crypto";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDatabase } from "@/db";
import { settings } from "@/db/schema";
import {
  buildGoogleOAuthUrl,
  resolveGoogleOAuthCredentials,
} from "@/lib/google-calendar";

export async function GET(req: Request) {
  try {
    const db = await ensureDatabase();
    const [row] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1);

    const { clientId, clientSecret } = resolveGoogleOAuthCredentials(row);
    const origin = new URL(req.url).origin;

    if (!clientId || !clientSecret) {
      return NextResponse.redirect(
        `${origin}/?gcal=error&reason=${encodeURIComponent(
          "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set in .env.local or Vercel Environment Variables."
        )}`
      );
    }

    const state = crypto.randomBytes(16).toString("hex");
    const redirectUri = `${origin}/api/google/callback`;
    const authUrl = buildGoogleOAuthUrl({ clientId, redirectUri, state });

    const res = NextResponse.redirect(authUrl);
    res.cookies.set("mintpulse_gcal_state", state, {
      httpOnly: true,
      sameSite: "lax",
      secure: origin.startsWith("https://"),
      maxAge: 600,
      path: "/",
    });
    return res;
  } catch (err) {
    const origin = new URL(req.url).origin;
    return NextResponse.redirect(
      `${origin}/?gcal=error&reason=${encodeURIComponent(
        err instanceof Error ? err.message : "Could not start Google login"
      )}`
    );
  }
}
