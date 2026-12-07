import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  whatsappEnabled: integer("whatsapp_enabled", { mode: "boolean" })
    .notNull()
    .default(true),
  whatsappPhone: text("whatsapp_phone").notNull().default(""),
  callmebotApiKey: text("callmebot_api_key").notNull().default(""),
  telegramEnabled: integer("telegram_enabled", { mode: "boolean" })
    .notNull()
    .default(false),
  telegramBotToken: text("telegram_bot_token").notNull().default(""),
  telegramChatId: text("telegram_chat_id").notNull().default(""),
  webSoundEnabled: integer("web_sound_enabled", { mode: "boolean" })
    .notNull()
    .default(true),
  defaultOffsets: text("default_offsets")
    .notNull()
    .default("[30, 10, 5, 1, 0]"),
  defaultFinalStretch: integer("default_final_stretch", { mode: "boolean" })
    .notNull()
    .default(true),
  calendarFeedToken: text("calendar_feed_token").notNull(),
  timezone: text("timezone").notNull().default("Asia/Kolkata"),
  // Google Calendar OAuth 2.0 Auto-Sync (100% Free)
  googleClientId: text("google_client_id").notNull().default(""),
  googleClientSecret: text("google_client_secret").notNull().default(""),
  googleAccessToken: text("google_access_token").notNull().default(""),
  googleRefreshToken: text("google_refresh_token").notNull().default(""),
  googleTokenExpiry: integer("google_token_expiry").notNull().default(0),
  googleEmail: text("google_email").notNull().default(""),
  googleCalendarAutoSync: integer("google_calendar_auto_sync", {
    mode: "boolean",
  })
    .notNull()
    .default(true),
  updatedAt: integer("updated_at").notNull(),
});

export const nftMints = sqliteTable("nft_mints", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  url: text("url").notNull(),
  marketplace: text("marketplace").notNull().default("custom"),
  imageUrl: text("image_url"),
  chain: text("chain").notNull().default("ETH"),
  mintPrice: text("mint_price"),
  mintStage: text("mint_stage").notNull().default("PUBLIC"),
  mintAt: integer("mint_at").notNull(), // UTC epoch ms
  finalStretchSnooze: integer("final_stretch_snooze", { mode: "boolean" })
    .notNull()
    .default(true),
  notes: text("notes"),
  status: text("status").notNull().default("UPCOMING"), // UPCOMING | LIVE | MINTED | ARCHIVED
  googleEventId: text("google_event_id"),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
});

export const reminders = sqliteTable("reminders", {
  id: text("id").primaryKey(),
  mintId: text("mint_id")
    .notNull()
    .references(() => nftMints.id, { onDelete: "cascade" }),
  offsetMinutes: integer("offset_minutes").notNull(), // >=0 for pre-mint, -1 for ad-hoc snooze
  label: text("label").notNull(),
  triggerAt: integer("trigger_at").notNull(), // UTC epoch ms
  isSnooze: integer("is_snooze", { mode: "boolean" }).notNull().default(false),
  status: text("status").notNull().default("PENDING"), // PENDING | SENT | SNOOZED | FAILED | CANCELLED
  sentAt: integer("sent_at"),
  errorMessage: text("error_message"),
  googleEventId: text("google_event_id"),
  createdAt: integer("created_at").notNull(),
});

export const notificationLogs = sqliteTable("notification_logs", {
  id: text("id").primaryKey(),
  mintId: text("mint_id"),
  reminderId: text("reminder_id"),
  channel: text("channel").notNull(), // whatsapp | telegram | web | calendar
  recipient: text("recipient").notNull(),
  message: text("message").notNull(),
  status: text("status").notNull(), // SUCCESS | FAILED | SKIPPED
  responseDetail: text("response_detail"),
  createdAt: integer("created_at").notNull(),
});

export type SettingsRow = typeof settings.$inferSelect;
export type NftMintRow = typeof nftMints.$inferSelect;
export type ReminderRow = typeof reminders.$inferSelect;
export type NotificationLogRow = typeof notificationLogs.$inferSelect;
