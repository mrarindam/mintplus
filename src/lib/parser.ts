import type { ChainType, MarketplaceType, ParsedNftMeta } from "./types";

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectMarketplace(urlObj: URL): MarketplaceType {
  const host = urlObj.hostname.toLowerCase().replace(/^www\./, "");
  if (host.includes("opensea.io")) return "opensea";
  if (host.includes("magiceden.")) return "magiceden";
  if (host.includes("zora.co")) return "zora";
  if (host.includes("blur.io")) return "blur";
  if (host.includes("mint.fun")) return "mintfun";
  if (host.includes("highlight.xyz")) return "highlight";
  if (host.includes("manifold.xyz")) return "manifold";
  if (host === "x.com" || host === "twitter.com" || host.endsWith(".x.com")) {
    return "x";
  }
  return "custom";
}

export function detectChain(urlObj: URL, marketplace: MarketplaceType): ChainType {
  const full = `${urlObj.hostname}${urlObj.pathname}`.toLowerCase();
  if (full.includes("robinhood")) return "ROBINHOOD";
  if (full.includes("/solana") || full.includes("chain=solana")) return "SOL";
  if (full.includes("/base") || full.includes("base:")) return "BASE";
  if (full.includes("/matic") || full.includes("/polygon")) return "POLYGON";
  if (full.includes("/arbitrum") || full.includes("/arb")) return "ARB";
  if (full.includes("/bitcoin") || full.includes("/ordinals") || full.includes("/btc")) {
    return "BTC";
  }
  if (full.includes("/monad")) return "MONAD";
  if (marketplace === "magiceden") return "SOL";
  if (marketplace === "zora") return "BASE";
  return "ETH";
}

export function extractOpenSeaFallbackImage(urlObj: URL): string | null {
  const host = urlObj.hostname.toLowerCase().replace(/^www\./, "");
  if (!host.includes("opensea.io")) return null;
  const match = urlObj.pathname.match(/^\/collection\/([^/?#]+)/i);
  if (!match?.[1]) return null;
  return `https://opensea.io/collection/${encodeURIComponent(match[1])}/opengraph-image`;
}

function titleFromSlug(urlObj: URL, marketplace: MarketplaceType): string {
  const segments = urlObj.pathname
    .split("/")
    .map((s) => s.trim())
    .filter(Boolean);

  if (marketplace === "x" && segments.length >= 1) {
    return `@${segments[0]} NFT Mint`;
  }

  const ignored = new Set([
    "collection",
    "collections",
    "assets",
    "asset",
    "item",
    "items",
    "drops",
    "drop",
    "launchpad",
    "marketplace",
    "mint",
    "overview",
    "ethereum",
    "solana",
    "polygon",
    "matic",
    "base",
    "arbitrum",
    "collect",
    "status",
  ]);

  const meaningful = segments.filter(
    (seg) =>
      !ignored.has(seg.toLowerCase()) &&
      !/^0x[a-f0-9]{16,}$/i.test(seg) &&
      !/^\d{8,}$/.test(seg)
  );

  const candidate = meaningful[meaningful.length - 1] || urlObj.hostname.replace(/^www\./, "");
  return candidate
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .slice(0, 80);
}

function extractMetaContent(html: string, key: string): string | null {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
      "i"
    ),
    new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
      "i"
    ),
  ];
  for (const re of patterns) {
    const match = html.match(re);
    if (match?.[1]) {
      return decodeHtmlEntities(match[1]);
    }
  }
  return null;
}

function extractDetectedMintTime(
  html: string,
  description: string | null
): { mintAt: number | null; note: string | null } {
  const now = Date.now();
  const minFuture = now + 60_000;
  const maxFuture = now + 180 * 86_400_000;

  // 1. Check JSON-LD or embedded JSON timestamp keys
  const jsonIsoPatterns = [
    /"(?:startDate|mintStart|startTime|publicSaleStart|dropStart|availabilityStarts)"\s*:\s*"([^"]+)"/i,
  ];
  for (const re of jsonIsoPatterns) {
    const m = html.match(re);
    if (m?.[1]) {
      const parsed = Date.parse(m[1]);
      if (Number.isFinite(parsed) && parsed >= minFuture && parsed <= maxFuture) {
        return {
          mintAt: parsed,
          note: "Auto-detected exact mint timestamp from page metadata",
        };
      }
    }
  }

  // 2. Check embedded unix timestamp fields (seconds or ms)
  const unixRe =
    /"(?:mintStart|startTime|publicStartTime|dropStartTime|startTimestamp)"\s*:\s*(\d{10,13})/i;
  const unixMatch = html.match(unixRe);
  if (unixMatch?.[1]) {
    const rawNum = Number(unixMatch[1]);
    const ms = unixMatch[1].length === 10 ? rawNum * 1000 : rawNum;
    if (ms >= minFuture && ms <= maxFuture) {
      return {
        mintAt: ms,
        note: "Auto-detected mint countdown timestamp from page data",
      };
    }
  }

  // 3. Check relative human text like "live in 4 hours" or "starts in 5h 30m"
  const textSample = `${description ?? ""} ${html.slice(0, 25_000)}`;
  const relRe =
    /(?:live|mint(?:ing)?|starts?|drops?)\s+in\s+(?:(\d{1,2})\s*(?:d|days?)\s*)?(?:(\d{1,2})\s*(?:h|hrs?|hours?)\s*)?(?:(\d{1,2})\s*(?:m|mins?|minutes?))?/i;
  const relMatch = textSample.match(relRe);
  if (relMatch && (relMatch[1] || relMatch[2] || relMatch[3])) {
    const d = Number(relMatch[1] || 0);
    const h = Number(relMatch[2] || 0);
    const mins = Number(relMatch[3] || 0);
    const totalMs = ((d * 24 + h) * 60 + mins) * 60_000;
    if (totalMs >= 60_000 && totalMs <= maxFuture - now) {
      return {
        mintAt: now + totalMs,
        note: `Auto-detected relative countdown (${d ? `${d}d ` : ""}${h ? `${h}h ` : ""}${mins ? `${mins}m` : ""})`.trim(),
      };
    }
  }

  return { mintAt: null, note: null };
}

function cleanPageTitle(rawTitle: string): string {
  return rawTitle
    .replace(/\s*\|\s*OpenSea.*$/i, "")
    .replace(/\s*-\s*Collection\s*\|\s*OpenSea.*$/i, "")
    .replace(/\s*\|\s*Magic Eden.*$/i, "")
    .replace(/\s*\|\s*Zora.*$/i, "")
    .replace(/\s*\/\s*X$/i, "")
    .replace(/\s+on X:.*$/i, "")
    .trim()
    .slice(0, 100);
}

export async function parseNftUrl(rawUrl: string): Promise<ParsedNftMeta> {
  const trimmed = rawUrl.trim();
  const normalized = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  const urlObj = new URL(normalized);
  if (!["http:", "https:"].includes(urlObj.protocol)) {
    throw new Error("Only http:// and https:// URLs are supported.");
  }

  const marketplace = detectMarketplace(urlObj);
  const chain = detectChain(urlObj, marketplace);
  const fallbackTitle = titleFromSlug(urlObj, marketplace);
  const openSeaFallbackImg = extractOpenSeaFallbackImage(urlObj);

  let title = fallbackTitle;
  let imageUrl: string | null = openSeaFallbackImg;
  let description: string | null = null;
  let detectedMintAt: number | null = null;
  let detectedNote: string | null = null;
  let fetchWarning: string | null = null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);

  try {
    const res = await fetch(urlObj.toString(), {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });

    if (!res.ok) {
      fetchWarning = openSeaFallbackImg
        ? "OpenSea collection title & logo ready — set your mint time below."
        : `Site blocked auto-preview (HTTP ${res.status}) — filled smart title from URL. Set mint time below.`;
    } else {
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("text/html") || contentType.includes("application/xhtml")) {
        const html = (await res.text()).slice(0, 250_000);

        const ogTitle =
          extractMetaContent(html, "og:title") ||
          extractMetaContent(html, "twitter:title");
        const htmlTitleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
        const rawTitle = ogTitle || (htmlTitleMatch?.[1] ? decodeHtmlEntities(htmlTitleMatch[1]) : "");

        if (
          rawTitle &&
          !/just a moment|attention required|access denied|cloudflare|log in|opensea,\s*(the largest|exchange everything)|magic eden\s*[-–|]\s*nft marketplace|x\.\s*it[’']s what[’']s happening/i.test(
            rawTitle
          )
        ) {
          const cleaned = cleanPageTitle(rawTitle);
          if (cleaned.length >= 2) {
            title = cleaned;
          }
        }

        const rawImg =
          extractMetaContent(html, "og:image") ||
          extractMetaContent(html, "twitter:image");
        if (rawImg) {
          try {
            imageUrl = new URL(rawImg, urlObj.origin).toString();
          } catch {
            imageUrl = null;
          }
        }

        description =
          extractMetaContent(html, "og:description") ||
          extractMetaContent(html, "description");

        const detected = extractDetectedMintTime(html, description);
        detectedMintAt = detected.mintAt;
        detectedNote = detected.note;
      }
    }
  } catch {
    fetchWarning = openSeaFallbackImg
      ? "OpenSea collection title & logo ready — set your mint time below."
      : "Could not auto-fetch preview (timeout or anti-bot). Smart title filled from URL — set your mint time below.";
  } finally {
    clearTimeout(timer);
  }

  return {
    url: urlObj.toString(),
    title,
    marketplace,
    chain,
    imageUrl,
    description,
    detectedMintAt,
    detectedNote,
    fetchWarning,
  };
}
