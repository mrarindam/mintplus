/**
 * Edge + Node.js compatible cryptographic session tokens using Web Crypto API (HMAC-SHA256).
 * Safe to import in Next.js Edge Middleware (`src/middleware.ts`) and Node API routes.
 */

export const SESSION_COOKIE_NAME = "mintpulse_session";
export const SESSION_DURATION_SEC = 60 * 60 * 24 * 90; // 90 days

export interface SessionPayload {
  sub: string;
  iat: number;
  exp: number;
  v: 1;
}

function getSessionSecret(): string | null {
  const secret = process.env.APP_SESSION_SECRET?.trim();
  if (secret && secret.length >= 16) {
    return secret;
  }
  // Derive deterministic fallback ONLY if APP_PASSWORD is set (still never hardcoded)
  const pass = process.env.APP_PASSWORD?.trim();
  const email = process.env.APP_LOGIN_EMAIL?.trim();
  if (pass && email) {
    return `mintpulse-v1:${email.toLowerCase()}:${pass}:session-key`;
  }
  return null;
}

export function isAuthConfigured(): boolean {
  return Boolean(
    process.env.APP_LOGIN_EMAIL?.trim() && process.env.APP_PASSWORD?.trim()
  );
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(input.length / 4) * 4, "=");
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

async function hmacSha256(message: string, secret: string): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(message));
  return new Uint8Array(sig);
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

export async function createSessionToken(email: string): Promise<string> {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error("APP_SESSION_SECRET / APP_PASSWORD is not configured.");
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: SessionPayload = {
    sub: email.toLowerCase().trim(),
    iat: nowSec,
    exp: nowSec + SESSION_DURATION_SEC,
    v: 1,
  };
  const encodedPayload = bytesToBase64Url(
    new TextEncoder().encode(JSON.stringify(payload))
  );
  const sigBytes = await hmacSha256(encodedPayload, secret);
  const encodedSig = bytesToBase64Url(sigBytes);
  return `${encodedPayload}.${encodedSig}`;
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token || typeof token !== "string") return null;
  const secret = getSessionSecret();
  if (!secret) return null;

  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) return null;

  const providedSig = base64UrlToBytes(encodedSig);
  if (!providedSig) return null;

  const expectedSig = await hmacSha256(encodedPayload, secret);
  if (!constantTimeEqual(providedSig, expectedSig)) {
    return null;
  }

  const payloadBytes = base64UrlToBytes(encodedPayload);
  if (!payloadBytes) return null;

  try {
    const parsed = JSON.parse(
      new TextDecoder().decode(payloadBytes)
    ) as SessionPayload;

    if (
      parsed.v !== 1 ||
      typeof parsed.sub !== "string" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (parsed.exp <= nowSec) {
      return null;
    }

    // Verify token belongs to the configured owner email
    const allowedEmail = process.env.APP_LOGIN_EMAIL?.trim().toLowerCase();
    if (allowedEmail && parsed.sub.toLowerCase() !== allowedEmail) {
      return null;
    }

    return parsed;
  } catch {
    return null;
  }
}
