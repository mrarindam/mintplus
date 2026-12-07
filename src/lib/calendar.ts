import type { NftMintRow, ReminderRow } from "@/db/schema";

function toIcsUtcDate(epochMs: number): string {
  const d = new Date(epochMs);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(
    d.getUTCDate()
  )}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(
    d.getUTCSeconds()
  )}Z`;
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

export function buildGoogleCalendarUrl(mint: {
  title: string;
  url: string;
  mintAt: number;
  chain: string;
  mintStage: string;
  mintPrice?: string | null;
  notes?: string | null;
}): string {
  const start = toIcsUtcDate(mint.mintAt);
  const end = toIcsUtcDate(mint.mintAt + 30 * 60_000);
  const detailsLines = [
    `NFT Mint Alert via MintPulse`,
    `Mint Link: ${mint.url}`,
    `Chain: ${mint.chain} | Stage: ${mint.mintStage}${mint.mintPrice ? ` | Price: ${mint.mintPrice}` : ""}`,
    mint.notes ? `Notes: ${mint.notes}` : null,
  ].filter(Boolean);

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `🔥 NFT Mint: ${mint.title}`,
    dates: `${start}/${end}`,
    details: detailsLines.join("\n"),
    location: mint.url,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function buildVEventBlock(
  mint: NftMintRow,
  mintReminders: ReminderRow[]
): string {
  const start = toIcsUtcDate(mint.mintAt);
  const end = toIcsUtcDate(mint.mintAt + 30 * 60_000);
  const dtStamp = toIcsUtcDate(mint.updatedAt || Date.now());

  const descriptionParts = [
    `NFT Mint Link: ${mint.url}`,
    `Chain: ${mint.chain} | Stage: ${mint.mintStage}${mint.mintPrice ? ` | Price: ${mint.mintPrice}` : ""}`,
    mint.notes ? `Notes: ${mint.notes}` : "",
  ].filter(Boolean);

  // Deduplicate alarm minutes for clean phone notifications
  const alarmOffsets = Array.from(
    new Set(
      mintReminders
        .filter((r) => r.status !== "CANCELLED" && r.offsetMinutes >= 0)
        .map((r) => r.offsetMinutes)
    )
  ).sort((a, b) => b - a);

  if (alarmOffsets.length === 0) {
    alarmOffsets.push(10, 5, 1, 0);
  }

  const alarms = alarmOffsets
    .map((mins) => {
      const trigger = mins === 0 ? "PT0S" : `-PT${mins}M`;
      const desc =
        mins === 0
          ? `${mint.title} is MINTING LIVE NOW!`
          : `${mint.title} mint starts in ${mins} min!`;
      return [
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `TRIGGER:${trigger}`,
        `DESCRIPTION:${escapeIcsText(desc)}`,
        "END:VALARM",
      ].join("\r\n");
    })
    .join("\r\n");

  return [
    "BEGIN:VEVENT",
    `UID:mintpulse-${mint.id}@mintpulse.local`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${escapeIcsText(`🔥 NFT Mint: ${mint.title}`)}`,
    `DESCRIPTION:${escapeIcsText(descriptionParts.join("\n"))}`,
    `URL:${mint.url}`,
    `LOCATION:${escapeIcsText(mint.url)}`,
    "STATUS:CONFIRMED",
    alarms,
    "END:VEVENT",
  ].join("\r\n");
}

export function buildSingleMintIcs(
  mint: NftMintRow,
  mintReminders: ReminderRow[]
): string {
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//MintPulse//NFT Mint Reminder Bot//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    buildVEventBlock(mint, mintReminders),
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

export function buildCalendarFeedIcs(
  items: Array<{ mint: NftMintRow; reminders: ReminderRow[] }>
): string {
  const events = items
    .map(({ mint, reminders }) => buildVEventBlock(mint, reminders))
    .join("\r\n");

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//MintPulse//NFT Mint Reminder Bot//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:MintPulse NFT Mints",
    "X-WR-CALDESC:Personal NFT Mint Countdown & Reminder Calendar",
    "REFRESH-INTERVAL;VALUE=DURATION:PT15M",
    "X-PUBLISHED-TTL:PT15M",
    events,
    "END:VCALENDAR",
    "",
  ]
    .filter(Boolean)
    .join("\r\n");
}
