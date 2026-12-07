import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureDatabase } from "@/db";
import { settings } from "@/db/schema";
import {
  exchangeGoogleCode,
  resolveGoogleOAuthCredentials,
} from "@/lib/google-calendar";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = url.origin;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthErr = url.searchParams.get("error");

  if (oauthErr) {
    return NextResponse.redirect(
      `${origin}/?gcal=error&reason=${encodeURIComponent(
        oauthErr === "access_denied"
          ? "Google Calendar access was cancelled."
          : `Google OAuth error: ${oauthErr}`
      )}`
    );
  }

  const cookieStore = await cookies();
  const savedState = cookieStore.get("mintpulse_gcal_state")?.value;

  if (!code || !state || !savedState || state !== savedState) {
    return NextResponse.redirect(
      `${origin}/?gcal=error&reason=${encodeURIComponent(
        "OAuth state mismatch. Please try connecting Google Calendar again."
      )}`
    );
  }

  try {
    const db = await ensureDatabase();
    const [row] = await db
      .select()
      .from(settings)
      .where(eq(settings.id, 1))
      .limit(1);

    const { clientId, clientSecret } = resolveGoogleOAuthCredentials(row);
    if (!clientId || !clientSecret) {
      throw new Error("Google Client ID / Secret missing.");
    }

    const redirectUri = `${origin}/api/google/callback`;
    const tokens = await exchangeGoogleCode({
      code,
      clientId,
      clientSecret,
      redirectUri,
    });

    await db
      .update(settings)
      .set({
        googleAccessToken: tokens.accessToken,
        googleRefreshToken:
          tokens.refreshToken || row?.googleRefreshToken || "",
        googleTokenExpiry: tokens.expiresAt,
        googleEmail: tokens.email || row?.googleEmail || "",
        googleCalendarAutoSync: true,
        updatedAt: Date.now(),
      })
      .where(eq(settings.id, 1));

    const res = NextResponse.redirect(`${origin}/?gcal=connected`);
    res.cookies.delete("mintpulse_gcal_state");
    return res;
  } catch (err) {
    const res = NextResponse.redirect(
      `${origin}/?gcal=error&reason=${encodeURIComponent(
        err instanceof Error ? err.message : "Failed to connect Google Calendar"
      )}`
    );
    res.cookies.delete("mintpulse_gcal_state");
    return res;
  }
}
