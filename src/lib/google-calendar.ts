import crypto from "crypto";
import { asc, eq } from "drizzle-orm";
import { ensureDatabase } from "@/db";
import {
  nftMints,
  notificationLogs,
  reminders,
  settings,
  type NftMintRow,
  type ReminderRow,
  type SettingsRow,
} from "@/db/schema";

const GOOGLE_AUTH_ENDPOINT = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_ENDPOINT = "https://www.googleapis.com/oauth2/v2/userinfo";
const GOOGLE_CALENDAR_EVENTS_API =
  "https://www.googleapis.com/calendar/v3/calendars/primary/events";

export function resolveGoogleOAuthCredentials(row?: SettingsRow | null): {
  clientId: string;
  clientSecret: string;
  fromEnv: boolean;
} {
  const envId = process.env.GOOGLE_CLIENT_ID?.trim() || "";
  const envSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || "";
  const dbId = row?.googleClientId?.trim() || "";
  const dbSecret = row?.googleClientSecret?.trim() || "";

  // Prefer environment variables (.env.local / Vercel Env Vars) first
  const clientId = envId || dbId;
  const clientSecret = envSecret || dbSecret;
  return {
    clientId,
    clientSecret,
    fromEnv: Boolean(envId && envSecret),
  };
}

export function buildGoogleOAuthUrl(params: {
  clientId: string;
  redirectUri: string;
  state: string;
}): string {
  const url = new URL(GOOGLE_AUTH_ENDPOINT);
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set(
    "scope",
    "https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/userinfo.email"
  );
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "consent");
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("state", params.state);
  return url.toString();
}

export async function exchangeGoogleCode(params: {
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  email: string;
}> {
  const body = new URLSearchParams({
    code: params.code,
    client_id: params.clientId,
    client_secret: params.clientSecret,
    redirect_uri: params.redirectUri,
    grant_type: "authorization_code",
  });

  const res = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };

  if (!res.ok || !data.access_token) {
    throw new Error(
      data.error_description || data.error || "Google token exchange failed"
    );
  }

  let email = "";
  try {
    const uRes = await fetch(GOOGLE_USERINFO_ENDPOINT, {
      headers: { Authorization: `Bearer ${data.access_token}` },
    });
    if (uRes.ok) {
      const uData = (await uRes.json()) as { email?: string };
      email = uData.email || "";
    }
  } catch {
    // non-fatal
  }

  const expiresInSec = data.expires_in ?? 3500;
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || "",
    expiresAt: Date.now() + expiresInSec * 1000,
    email,
  };
}

export async function getValidGoogleAccessToken(): Promise<{
  accessToken: string;
  email: string;
} | null> {
  const db = await ensureDatabase();
  const [row] = await db
    .select()
    .from(settings)
    .where(eq(settings.id, 1))
    .limit(1);

  if (!row) return null;
  if (!row.googleAccessToken && !row.googleRefreshToken) return null;

  const now = Date.now();
  // Return cached token if still valid for > 60 seconds
  if (row.googleAccessToken && row.googleTokenExpiry > now + 60_000) {
    return { accessToken: row.googleAccessToken, email: row.googleEmail };
  }

  // Refresh using refresh_token
  if (!row.googleRefreshToken) {
    return null;
  }

  const { clientId, clientSecret } = resolveGoogleOAuthCredentials(row);
  if (!clientId || !clientSecret) {
    return null;
  }

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: row.googleRefreshToken,
    grant_type: "refresh_token",
  });

  const res = await fetch(GOOGLE_TOKEN_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: body.toString(),
  });

  const data = (await res.json()) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
  };

  if (!res.ok || !data.access_token) {
    return null;
  }

  const nextExpiry = now + (data.expires_in ?? 3500) * 1000;
  await db
    .update(settings)
    .set({
      googleAccessToken: data.access_token,
      googleTokenExpiry: nextExpiry,
      updatedAt: now,
    })
    .where(eq(settings.id, 1));

  return { accessToken: data.access_token, email: row.googleEmail };
}

/**
 * Google Calendar API supports up to 5 custom popup overrides per event (0..40320 mins).
 * We prioritize the 5 closest reminders to mint time (e.g. 0m LIVE, 1m, 5m, 10m, 30m)
 * so the user's phone rings rapidly right before & at mint start!
 */
export function selectGooglePopupOverrides(
  mintReminders: ReminderRow[],
  finalStretchSnooze: boolean
): Array<{ method: "popup"; minutes: number }> {
  const offsetSet = new Set<number>();
  for (const r of mintReminders) {
    if (r.status !== "CANCELLED" && r.offsetMinutes >= 0 && r.offsetMinutes <= 40320) {
      offsetSet.add(r.offsetMinutes);
    }
  }

  if (finalStretchSnooze) {
    offsetSet.add(5);
    offsetSet.add(1);
    offsetSet.add(0);
  }

  if (offsetSet.size === 0) {
    [30, 10, 5, 1, 0].forEach((m) => offsetSet.add(m));
  }

  // Sort ascending (0m, 1m, 5m, 10m, 30m...) and keep the 5 most urgent alerts
  const top5 = Array.from(offsetSet)
    .sort((a, b) => a - b)
    .slice(0, 5);

  return top5.map((minutes) => ({ method: "popup" as const, minutes }));
}

function buildGoogleEventPayload(
  mint: NftMintRow,
  mintReminders: ReminderRow[]
) {
  const startIso = new Date(mint.mintAt).toISOString();
  const endIso = new Date(mint.mintAt + 30 * 60_000).toISOString();
  const overrides = selectGooglePopupOverrides(
    mintReminders,
    mint.finalStretchSnooze
  );

  const alertSummary = overrides
    .map((o) => (o.minutes === 0 ? "At Mint Start (LIVE)" : `${o.minutes}m before`))
    .join(", ");

  const descriptionLines = [
    `🔥 NFT Mint Link: ${mint.url}`,
    ``,
    `⛓️ Chain: ${mint.chain} | Stage: ${mint.mintStage}${mint.mintPrice ? ` | Price: ${mint.mintPrice}` : ""}`,
    `🔔 Phone Popups Set: ${alertSummary}`,
    mint.notes ? `📝 Notes: ${mint.notes}` : null,
    ``,
    `Auto-synced by MintPulse`,
  ].filter((x) => x !== null);

  return {
    summary: `🔥 NFT Mint: ${mint.title}`,
    location: mint.url,
    description: descriptionLines.join("\n"),
    colorId: "11", // Tomato red — high urgency visibility in Google Calendar
    start: { dateTime: startIso },
    end: { dateTime: endIso },
    reminders: {
      useDefault: false,
      overrides,
    },
  };
}

export async function syncMintToGoogleCalendar(mintId: string): Promise<{
  ok: boolean;
  googleEventId?: string;
  popupMinutes?: number[];
  detail: string;
}> {
  const db = await ensureDatabase();
  const auth = await getValidGoogleAccessToken();
  if (!auth) {
    return {
      ok: false,
      detail: "Google Calendar is not connected.",
    };
  }

  const [mint] = await db
    .select()
    .from(nftMints)
    .where(eq(nftMints.id, mintId))
    .limit(1);

  if (!mint) {
    return { ok: false, detail: "Mint not found." };
  }

  const mintReminders = await db
    .select()
    .from(reminders)
    .where(eq(reminders.mintId, mintId))
    .orderBy(asc(reminders.triggerAt));

  const payload = buildGoogleEventPayload(mint, mintReminders);
  const popupMinutes = payload.reminders.overrides.map((o) => o.minutes);

  const method = mint.googleEventId ? "PATCH" : "POST";
  const endpoint = mint.googleEventId
    ? `${GOOGLE_CALENDAR_EVENTS_API}/${encodeURIComponent(mint.googleEventId)}`
    : GOOGLE_CALENDAR_EVENTS_API;

  try {
    let res = await fetch(endpoint, {
      method,
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    // If the user manually deleted the event in Google Calendar (404/410), recreate it cleanly
    if (mint.googleEventId && (res.status === 404 || res.status === 410)) {
      res = await fetch(GOOGLE_CALENDAR_EVENTS_API, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${auth.accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });
    }

    const data = (await res.json()) as {
      id?: string;
      error?: { message?: string };
    };

    if (!res.ok || !data.id) {
      const errMsg = data.error?.message || `Google Calendar HTTP ${res.status}`;
      await db.insert(notificationLogs).values({
        id: crypto.randomUUID(),
        mintId: mint.id,
        reminderId: null,
        channel: "calendar",
        recipient: auth.email || "Google Calendar",
        message: `Failed to sync "${mint.title}" to Google Calendar`,
        status: "FAILED",
        responseDetail: errMsg,
        createdAt: Date.now(),
      });
      return { ok: false, detail: errMsg };
    }

    await db
      .update(nftMints)
      .set({ googleEventId: data.id, updatedAt: Date.now() })
      .where(eq(nftMints.id, mint.id));

    const popupLabel = popupMinutes
      .map((m) => (m === 0 ? "LIVE" : `${m}m`))
      .join(", ");

    await db.insert(notificationLogs).values({
      id: crypto.randomUUID(),
      mintId: mint.id,
      reminderId: null,
      channel: "calendar",
      recipient: auth.email || "Google Calendar",
      message: `Synced "${mint.title}" → Google Calendar with ${popupMinutes.length} phone popups (${popupLabel})`,
      status: "SUCCESS",
      responseDetail: `Event ID: ${data.id}`,
      createdAt: Date.now(),
    });

    return {
      ok: true,
      googleEventId: data.id,
      popupMinutes,
      detail: `Synced with ${popupMinutes.length} phone popups (${popupLabel})`,
    };
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Google Calendar network error";
    return { ok: false, detail: msg };
  }
}

export async function deleteEventFromGoogleCalendar(
  googleEventId: string | null | undefined
): Promise<void> {
  if (!googleEventId) return;
  const auth = await getValidGoogleAccessToken();
  if (!auth) return;

  try {
    await fetch(
      `${GOOGLE_CALENDAR_EVENTS_API}/${encodeURIComponent(googleEventId)}`,
      {
        method: "DELETE",
        headers: { Authorization: `Bearer ${auth.accessToken}` },
      }
    );
  } catch {
    // non-fatal cleanup
  }
}

export async function createGoogleCalendarSnoozeEvent(params: {
  mint: NftMintRow;
  reminderId: string;
  triggerAt: number;
  label: string;
}): Promise<{ ok: boolean; googleEventId?: string; detail: string }> {
  const db = await ensureDatabase();
  const auth = await getValidGoogleAccessToken();
  if (!auth) {
    return { ok: false, detail: "Google Calendar not connected" };
  }

  const startIso = new Date(params.triggerAt).toISOString();
  const endIso = new Date(params.triggerAt + 10 * 60_000).toISOString();

  const payload = {
    summary: `💤 SNOOZE (${params.label}): ${params.mint.title}`,
    location: params.mint.url,
    description: `⏰ Snoozed NFT Mint Alert!\n🔗 Open Mint Link: ${params.mint.url}\n⛓️ Chain: ${params.mint.chain} | Stage: ${params.mint.mintStage}`,
    colorId: "6", // Tangerine — distinct snooze color
    start: { dateTime: startIso },
    end: { dateTime: endIso },
    reminders: {
      useDefault: false,
      overrides: [{ method: "popup", minutes: 0 }],
    },
  };

  try {
    const res = await fetch(GOOGLE_CALENDAR_EVENTS_API, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    const data = (await res.json()) as {
      id?: string;
      error?: { message?: string };
    };

    if (!res.ok || !data.id) {
      return {
        ok: false,
        detail: data.error?.message || `Google Calendar HTTP ${res.status}`,
      };
    }

    await db
      .update(reminders)
      .set({ googleEventId: data.id })
      .where(eq(reminders.id, params.reminderId));

    await db.insert(notificationLogs).values({
      id: crypto.randomUUID(),
      mintId: params.mint.id,
      reminderId: params.reminderId,
      channel: "calendar",
      recipient: auth.email || "Google Calendar",
      message: `Added Google Calendar snooze popup for "${params.mint.title}" (${params.label})`,
      status: "SUCCESS",
      responseDetail: `Event ID: ${data.id}`,
      createdAt: Date.now(),
    });

    return {
      ok: true,
      googleEventId: data.id,
      detail: "Snooze popup added to Google Calendar!",
    };
  } catch (err) {
    return {
      ok: false,
      detail: err instanceof Error ? err.message : "Snooze calendar sync failed",
    };
  }
}
