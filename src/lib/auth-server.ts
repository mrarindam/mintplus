import crypto from "crypto";
import { ensureDatabase, getLibsqlClient } from "@/db";

const IP_MAX_FAILS_15M = 5;
const IP_LOCKOUT_MS = 15 * 60_000; // 15 minutes
const GLOBAL_MAX_FAILS_1H = 12; // Stops distributed proxy/botnet password spraying
const GLOBAL_LOCKOUT_MS = 30 * 60_000; // 30 minutes

function sha256Buffer(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

/**
 * Constant-time credential verification using SHA-256 + crypto.timingSafeEqual.
 * Prevents timing side-channel leaks on both email and passcode length/characters.
 */
export function verifyCredentialsConstantTime(
  inputEmail: string,
  inputPassword: string
): boolean {
  const expectedEmail = process.env.APP_LOGIN_EMAIL?.trim().toLowerCase() || "";
  const expectedPassword = process.env.APP_PASSWORD?.trim() || "";

  if (!expectedEmail || !expectedPassword) {
    return false;
  }

  const normEmail = inputEmail.trim().toLowerCase();
  const normPass = inputPassword.trim();

  const emailMatch = crypto.timingSafeEqual(
    sha256Buffer(normEmail),
    sha256Buffer(expectedEmail)
  );
  const passMatch = crypto.timingSafeEqual(
    sha256Buffer(normPass),
    sha256Buffer(expectedPassword)
  );

  return emailMatch && passMatch;
}

export function extractClientIpHash(req: Request): string {
  const fwd =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip")?.trim() ||
    "local";
  return crypto
    .createHash("sha256")
    .update(`ip:${fwd}`)
    .digest("hex")
    .slice(0, 24);
}

/**
 * Database-backed brute-force protection (works across Vercel serverless instances).
 */
export async function checkBruteForceLockout(ipHash: string): Promise<{
  blocked: boolean;
  retryAfterSec: number;
  reason?: string;
}> {
  await ensureDatabase();
  const client = getLibsqlClient();
  const now = Date.now();

  // Clean up entries older than 24h
  await client.execute({
    sql: "DELETE FROM auth_attempts WHERE created_at < ?;",
    args: [now - 24 * 60 * 60_000],
  });

  // 1. Check per-IP recent failures (15 min window)
  const ipRes = await client.execute({
    sql: `
      SELECT COUNT(*) AS cnt, MAX(created_at) AS last_ts
      FROM auth_attempts
      WHERE ip_hash = ? AND success = 0 AND created_at > ?;
    `,
    args: [ipHash, now - IP_LOCKOUT_MS],
  });

  const ipFails = Number(ipRes.rows[0]?.cnt ?? 0);
  const ipLast = Number(ipRes.rows[0]?.last_ts ?? 0);

  if (ipFails >= IP_MAX_FAILS_15M) {
    const unlockAt = ipLast + IP_LOCKOUT_MS;
    const retryAfterSec = Math.max(1, Math.ceil((unlockAt - now) / 1000));
    return {
      blocked: true,
      retryAfterSec,
      reason: `Too many failed attempts. Locked for ${Math.ceil(retryAfterSec / 60)} minute(s).`,
    };
  }

  // 2. Check global failures across all IPs (stops rotating proxy/script spraying)
  const globalRes = await client.execute({
    sql: `
      SELECT COUNT(*) AS cnt, MAX(created_at) AS last_ts
      FROM auth_attempts
      WHERE success = 0 AND created_at > ?;
    `,
    args: [now - GLOBAL_LOCKOUT_MS],
  });

  const globalFails = Number(globalRes.rows[0]?.cnt ?? 0);
  const globalLast = Number(globalRes.rows[0]?.last_ts ?? 0);

  if (globalFails >= GLOBAL_MAX_FAILS_1H) {
    const unlockAt = globalLast + GLOBAL_LOCKOUT_MS;
    const retryAfterSec = Math.max(1, Math.ceil((unlockAt - now) / 1000));
    return {
      blocked: true,
      retryAfterSec,
      reason: `Security lockout active due to repeated failed attempts. Try again in ${Math.ceil(retryAfterSec / 60)} minute(s).`,
    };
  }

  return { blocked: false, retryAfterSec: 0 };
}

export async function recordAuthAttempt(
  ipHash: string,
  success: boolean
): Promise<void> {
  await ensureDatabase();
  const client = getLibsqlClient();
  const now = Date.now();

  if (success) {
    // Clear prior failures for this IP on legitimate unlock
    await client.execute({
      sql: "DELETE FROM auth_attempts WHERE ip_hash = ? AND success = 0;",
      args: [ipHash],
    });
  } else {
    await client.execute({
      sql: "INSERT INTO auth_attempts (id, ip_hash, success, created_at) VALUES (?, ?, 0, ?);",
      args: [crypto.randomUUID(), ipHash, now],
    });
  }
}
