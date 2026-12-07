# MintPulse — 100% Free Personal NFT Mint Reminder Bot

A pro-class personal NFT mint tracker and automated reminder web app built with **Next.js (App Router)**, **TypeScript**, **Tailwind CSS**, and **Drizzle ORM + LibSQL**.

Designed to run **100% FREE (₹0 / $0 — no credit card, no subscriptions)** locally and on **Vercel**, with **instant Google Calendar Multi-Popup Phone Alerts**, **Final-Minute Snoozing**, and optional **WhatsApp (CallMeBot)** & **Telegram** alerts.

---

## Key Features

- **Instant Google Calendar Phone Popups (100% Free Auto-Sync)**:
  - Connect your Google Account once (free Google Cloud OAuth — no billing/card needed).
  - Every NFT mint you save automatically pushes to your phone's Google Calendar with **up to 5 rapid popup alarms** (e.g. `30m → 10m → 5m → 1m → MINT LIVE (0m)`).
  - Tapping **Snooze (`+1m`, `+2m`, `+5m`, `1m left`)** pushes an instant snooze popup directly to Google Calendar!
  - Editing, marking as Minted, or deleting a mint automatically updates/removes the synced calendar event.
  - Also includes 1-click Google Calendar links, `.ics` download with `VALARM`, and a live `.ics` subscription feed.
- **Paste Any NFT Link**: OpenSea, Magic Eden, Zora, Blur, mint.fun, X (Twitter), or any custom mint page — auto-detects title, marketplace, blockchain, and countdown metadata.
- **Dual Mint Time Picker**: Quick Countdown (`+15m`, `+1h`, `+4h`, `+5h`, custom hours/mins) OR Exact Date & Time (Local / UTC).
- **Final-Minute Snooze Mode**: Auto-escalates the last 5 minutes (`5m → 2m → 1m → LIVE`).
- **Optional Free WhatsApp (CallMeBot) + Free Telegram Backup + Dashboard Audio Chime**.

---

## Run Locally (Zero Config)

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The local SQLite database (`data/mintpulse.db`) initializes and migrates automatically.

---

## 2-Minute Free Google Calendar Auto-Sync Setup (No Credit Card)

1. Go to [Google Cloud Console — Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com), create a free project (no billing required), and click **Enable** on **Google Calendar API**.
2. Go to **APIs & Services → OAuth consent screen**:
   - Choose **External**, fill in App Name (`MintPulse`) and your email.
   - Under **Test users**, add your own Gmail address and save.
3. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID → Web application**:
   - Under **Authorized redirect URIs**, add:
     - Local: `http://localhost:3005/api/google/callback` (or `:3000`)
     - Vercel: `https://your-app.vercel.app/api/google/callback`
4. Copy the generated **Client ID** and **Client Secret**, open MintPulse → **Connect Google Calendar**, paste them in, and click **Save & Connect Google Calendar**.

---

## 100% Free Vercel Deployment

1. Create a free database at <https://turso.tech> (no credit card) and grab `DATABASE_URL` (`libsql://...`) + `DATABASE_AUTH_TOKEN`.
2. Import this GitHub repository on <https://vercel.com> (Hobby Free tier).
3. Add these Environment Variables in Vercel:
   - `DATABASE_URL`
   - `DATABASE_AUTH_TOKEN`
   - `GOOGLE_CLIENT_ID` (optional — can also be set in the UI)
   - `GOOGLE_CLIENT_SECRET` (optional — can also be set in the UI)
   - `CRON_SECRET` (any random password)
   - `NEXT_PUBLIC_APP_URL` (`https://your-app.vercel.app`)
4. Add `https://your-app.vercel.app/api/google/callback` to your Google Cloud OAuth Authorized Redirect URIs and click **Connect Google Calendar** on your live site!
