import { createClient, type Client } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import * as schema from "./schema";

let clientInstance: Client | null = null;
let dbInstance: LibSQLDatabase<typeof schema> | null = null;
let initializedPromise: Promise<void> | null = null;

export function getDatabaseUrl(): { url: string; isEphemeral: boolean } {
  const ensureFileDir = (fileUrl: string) => {
    if (!fileUrl.startsWith("file:")) return;
    const rawPath = fileUrl.slice("file:".length);
    const resolved = path.isAbsolute(rawPath)
      ? rawPath
      : path.resolve(process.cwd(), rawPath);
    const parentDir = path.dirname(resolved);
    if (!fs.existsSync(parentDir)) {
      fs.mkdirSync(parentDir, { recursive: true });
    }
  };

  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0) {
    const customUrl = process.env.DATABASE_URL.trim();
    ensureFileDir(customUrl);
    return { url: customUrl, isEphemeral: false };
  }
  if (process.env.VERCEL) {
    return { url: "file:/tmp/mintpulse.db", isEphemeral: true };
  }
  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return {
    url: `file:${path.join(dataDir, "mintpulse.db").replace(/\\/g, "/")}`,
    isEphemeral: false,
  };
}

export function getLibsqlClient(): Client {
  if (!clientInstance) {
    const { url } = getDatabaseUrl();
    const authToken = process.env.DATABASE_AUTH_TOKEN?.trim() || undefined;
    clientInstance = createClient({
      url,
      authToken,
    });
  }
  return clientInstance;
}

export function getDb(): LibSQLDatabase<typeof schema> {
  if (!dbInstance) {
    dbInstance = drizzle(getLibsqlClient(), { schema });
  }
  return dbInstance;
}

async function ensureColumn(
  client: Client,
  table: string,
  column: string,
  definition: string
): Promise<void> {
  const info = await client.execute(`PRAGMA table_info(${table});`);
  const exists = info.rows.some((r) => String(r.name) === column);
  if (!exists) {
    await client.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

export async function ensureDatabase(): Promise<LibSQLDatabase<typeof schema>> {
  const client = getLibsqlClient();
  const db = getDb();

  if (!initializedPromise) {
    initializedPromise = (async () => {
      await client.execute("PRAGMA foreign_keys = ON;");

      await client.execute(`
        CREATE TABLE IF NOT EXISTS settings (
          id INTEGER PRIMARY KEY,
          whatsapp_enabled INTEGER NOT NULL DEFAULT 1,
          whatsapp_phone TEXT NOT NULL DEFAULT '',
          callmebot_api_key TEXT NOT NULL DEFAULT '',
          telegram_enabled INTEGER NOT NULL DEFAULT 0,
          telegram_bot_token TEXT NOT NULL DEFAULT '',
          telegram_chat_id TEXT NOT NULL DEFAULT '',
          web_sound_enabled INTEGER NOT NULL DEFAULT 1,
          default_offsets TEXT NOT NULL DEFAULT '[30, 10, 5, 1, 0]',
          default_final_stretch INTEGER NOT NULL DEFAULT 1,
          calendar_feed_token TEXT NOT NULL,
          timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
          google_client_id TEXT NOT NULL DEFAULT '',
          google_client_secret TEXT NOT NULL DEFAULT '',
          google_access_token TEXT NOT NULL DEFAULT '',
          google_refresh_token TEXT NOT NULL DEFAULT '',
          google_token_expiry INTEGER NOT NULL DEFAULT 0,
          google_email TEXT NOT NULL DEFAULT '',
          google_calendar_auto_sync INTEGER NOT NULL DEFAULT 1,
          updated_at INTEGER NOT NULL
        );
      `);

      await client.execute(`
        CREATE TABLE IF NOT EXISTS nft_mints (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          url TEXT NOT NULL,
          marketplace TEXT NOT NULL DEFAULT 'custom',
          image_url TEXT,
          chain TEXT NOT NULL DEFAULT 'ETH',
          mint_price TEXT,
          mint_stage TEXT NOT NULL DEFAULT 'PUBLIC',
          mint_at INTEGER NOT NULL,
          final_stretch_snooze INTEGER NOT NULL DEFAULT 1,
          notes TEXT,
          status TEXT NOT NULL DEFAULT 'UPCOMING',
          google_event_id TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
      `);

      await client.execute(`
        CREATE TABLE IF NOT EXISTS reminders (
          id TEXT PRIMARY KEY,
          mint_id TEXT NOT NULL REFERENCES nft_mints(id) ON DELETE CASCADE,
          offset_minutes INTEGER NOT NULL,
          label TEXT NOT NULL,
          trigger_at INTEGER NOT NULL,
          is_snooze INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'PENDING',
          sent_at INTEGER,
          error_message TEXT,
          google_event_id TEXT,
          created_at INTEGER NOT NULL
        );
      `);

      // Safe idempotent migrations for existing local/Turso databases
      await ensureColumn(client, "settings", "google_client_id", "TEXT NOT NULL DEFAULT ''");
      await ensureColumn(client, "settings", "google_client_secret", "TEXT NOT NULL DEFAULT ''");
      await ensureColumn(client, "settings", "google_access_token", "TEXT NOT NULL DEFAULT ''");
      await ensureColumn(client, "settings", "google_refresh_token", "TEXT NOT NULL DEFAULT ''");
      await ensureColumn(client, "settings", "google_token_expiry", "INTEGER NOT NULL DEFAULT 0");
      await ensureColumn(client, "settings", "google_email", "TEXT NOT NULL DEFAULT ''");
      await ensureColumn(
        client,
        "settings",
        "google_calendar_auto_sync",
        "INTEGER NOT NULL DEFAULT 1"
      );
      await ensureColumn(client, "nft_mints", "google_event_id", "TEXT");
      await ensureColumn(client, "reminders", "google_event_id", "TEXT");

      await client.execute(`
        CREATE INDEX IF NOT EXISTS idx_reminders_trigger_status
        ON reminders(status, trigger_at);
      `);

      await client.execute(`
        CREATE INDEX IF NOT EXISTS idx_reminders_mint_id
        ON reminders(mint_id);
      `);

      await client.execute(`
        CREATE TABLE IF NOT EXISTS notification_logs (
          id TEXT PRIMARY KEY,
          mint_id TEXT,
          reminder_id TEXT,
          channel TEXT NOT NULL,
          recipient TEXT NOT NULL,
          message TEXT NOT NULL,
          status TEXT NOT NULL,
          response_detail TEXT,
          created_at INTEGER NOT NULL
        );
      `);

      await client.execute(`
        CREATE TABLE IF NOT EXISTS auth_attempts (
          id TEXT PRIMARY KEY,
          ip_hash TEXT NOT NULL,
          success INTEGER NOT NULL DEFAULT 0,
          created_at INTEGER NOT NULL
        );
      `);

      await client.execute(`
        CREATE INDEX IF NOT EXISTS idx_auth_attempts_ip_time
        ON auth_attempts(ip_hash, created_at);
      `);

      // Seed default settings row if absent
      const existing = await client.execute(
        "SELECT id FROM settings WHERE id = 1 LIMIT 1;"
      );
      if (existing.rows.length === 0) {
        const token = crypto.randomBytes(16).toString("hex");
        const now = Date.now();
        await client.execute({
          sql: `
            INSERT INTO settings (
              id, whatsapp_enabled, whatsapp_phone, callmebot_api_key,
              telegram_enabled, telegram_bot_token, telegram_chat_id,
              web_sound_enabled, default_offsets, default_final_stretch,
              calendar_feed_token, timezone,
              google_client_id, google_client_secret,
              google_access_token, google_refresh_token, google_token_expiry,
              google_email, google_calendar_auto_sync, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
          `,
          args: [
            1,
            1,
            process.env.CALLMEBOT_PHONE?.trim() ?? "",
            process.env.CALLMEBOT_API_KEY?.trim() ?? "",
            process.env.TELEGRAM_BOT_TOKEN && process.env.TELEGRAM_CHAT_ID ? 1 : 0,
            process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "",
            process.env.TELEGRAM_CHAT_ID?.trim() ?? "",
            1,
            JSON.stringify([30, 10, 5, 1, 0]),
            1,
            token,
            "Asia/Kolkata",
            process.env.GOOGLE_CLIENT_ID?.trim() ?? "",
            process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "",
            "",
            "",
            0,
            "",
            1,
            now,
          ],
        });
      }
    })().catch((err) => {
      initializedPromise = null;
      throw err;
    });
  }

  await initializedPromise;
  return db;
}
