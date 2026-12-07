# MintPulse — Personal NFT Mint Reminder & Calendar Alert Terminal

A pro-class personal NFT mint tracker and automated reminder web app built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **Drizzle ORM + Turso (LibSQL)**.

All sensitive credentials (Database, Google OAuth, optional WhatsApp/Telegram, and Cron secrets) are kept **strictly inside `.env.local` / Vercel Environment Variables** — never exposed in the public web UI.

---

## Features

- **Instant Google Calendar Multi-Popup Phone Alerts (100% Free)**:
  - Connect your Google Account once from the clean Settings modal.
  - Every NFT mint you save automatically creates an event on your phone's Google Calendar with **up to 5 rapid popup notifications** (e.g. `30m → 10m → 5m → 1m → MINT LIVE (0m)`).
  - Tapping **Snooze (`+1m`, `+2m`, `+5m`, `1m left`)** pushes an instant snooze popup directly to Google Calendar.
  - Editing, marking as Minted, or deleting a mint automatically syncs changes to Google Calendar.
- **Smart Link Auto-Detection**: Paste OpenSea, Magic Eden, Zora, Blur, mint.fun, X/Twitter, or any custom mint website link.
- **Dual Mint Time Picker**: Quick Countdown (`+15m`, `+1h`, `+4h`, `+5h`, custom hours/mins) or Exact Date & Time (Local / UTC).
- **Final-Minute Snooze Mode**: Auto-escalates the final 5 minutes (`5m → 2m → 1m → LIVE`).
- **Built-in `.ics` Calendar Exports**: Every NFT card supports 1-Click Add to Google Calendar and `.ics` download with embedded `VALARM` triggers.

---

## Environment Variables (`.env.local` & Vercel)

Copy `.env.example` to `.env.local` locally, or add these keys in **Vercel → Settings → Environment Variables**:

| Variable | Required | Description |
| :--- | :--- | :--- |
| `APP_LOGIN_EMAIL` | **Yes (Security)** | The sole owner email allowed to unlock MintPulse. |
| `APP_PASSWORD` | **Yes (Security)** | Secret owner passcode/PIN (fail-closed — all pages & APIs stay locked without it). |
| `APP_SESSION_SECRET` | **Yes (Security)** | Random 64-char hex key used to sign `HttpOnly` HMAC-SHA256 session cookies. |
| `ALLOWED_GOOGLE_EMAIL` | Recommended | Locks Google Calendar OAuth strictly to this Gmail address. |
| `DATABASE_URL` | **Yes (Prod)** | Turso LibSQL URL (`libsql://your-db.turso.io`). Falls back to local `./data/mintpulse.db` if omitted locally. |
| `DATABASE_AUTH_TOKEN` | **Yes (Prod)** | Turso Read/Write auth token (free at <https://turso.tech>, no card needed). |
| `GOOGLE_CLIENT_ID` | **Yes (G-Cal)** | Google Cloud OAuth 2.0 Web Client ID for instant Google Calendar multi-popup sync. |
| `GOOGLE_CLIENT_SECRET` | **Yes (G-Cal)** | Google Cloud OAuth 2.0 Client Secret. |
| `NEXT_PUBLIC_APP_URL` | Recommended | Your live app URL (e.g. `https://mintplus.vercel.app`). |
| `CRON_SECRET` | Optional | Protects `GET /api/cron/dispatch?secret=YOUR_SECRET` for external 1-minute crons (`cron-job.org`). |
| `CALLMEBOT_PHONE` | Optional | Personal WhatsApp phone with country code (e.g. `+919876543210`) for CallMeBot alerts. |
| `CALLMEBOT_API_KEY` | Optional | Free CallMeBot WhatsApp API key (<https://www.callmebot.com/blog/free-api-whatsapp-messages/>). |
| `TELEGRAM_BOT_TOKEN` | Optional | Free Telegram Bot token from `@BotFather` for backup alerts. |
| `TELEGRAM_CHAT_ID` | Optional | Your personal Telegram Chat ID (from `@userinfobot`). |

---

## Google Calendar OAuth Setup (100% Free, No Credit Card)

1. Open [Google Cloud Console — Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com), create a project, and click **Enable**.
2. Go to **Google Auth Platform → Branding**: fill App name (`MintPulse`), support email, homepage (`https://your-app.vercel.app`), privacy policy URL (`https://your-app.vercel.app`), authorized domain (`your-app.vercel.app`), and developer email.
3. Go to **Google Auth Platform → Audience**: add your Gmail under **Test users** (or click **Publish app** for permanent non-expiring personal tokens).
4. Go to **Clients → Create Client → Web application** and add Authorized Redirect URIs:
   - Local: `http://localhost:3005/api/google/callback`
   - Production: `https://your-app.vercel.app/api/google/callback`
5. Put the generated `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` into `.env.local` (locally) and **Vercel Environment Variables** (production).
6. Click **Connect Google Calendar** in MintPulse — done!

---

## Optional: Private `.ics` Calendar Subscription Feed

Each MintPulse database generates a private `calendar_feed_token` in the `settings` table. If you ever want to subscribe via Apple Calendar / Google Calendar URL instead of OAuth API:

```
https://your-app.vercel.app/api/calendar/<calendar_feed_token>.ics
```

*(For instant 0-second sync and custom 5-popup alarms, Google Calendar OAuth Auto-Sync above is strongly recommended over `.ics` URL subscriptions.)*

---

## Optional: 24/7 Free Cron for WhatsApp / Telegram Alerts

Google Calendar Auto-Sync works 24/7 with **zero cron required**. If you also configure optional `CALLMEBOT_*` or `TELEGRAM_*` env variables and want 1-minute precision alerts on Vercel Hobby (Free):

1. Set a random `CRON_SECRET` in Vercel Environment Variables.
2. Create a free 1-minute job at <https://cron-job.org> pointing to:
   ```
   https://your-app.vercel.app/api/cron/dispatch?secret=YOUR_CRON_SECRET
   ```

---

## Local Development

```bash
npm install
npm run lint
npm run build
npm run dev
```
