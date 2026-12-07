import { sanitizePhone } from "@/lib/utils";

export interface WhatsAppSendResult {
  ok: boolean;
  detail: string;
}

/**
 * 100% Free Personal WhatsApp Notification via CallMeBot API.
 * No Meta Business account, no credit card, no subscription required.
 * Endpoint: https://api.callmebot.com/whatsapp.php?phone=...&text=...&apikey=...
 */
export async function sendCallMeBotWhatsApp(params: {
  phone: string;
  apiKey: string;
  message: string;
}): Promise<WhatsAppSendResult> {
  const cleanPhone = sanitizePhone(params.phone);
  const cleanKey = params.apiKey.trim();

  if (!cleanPhone || !cleanKey) {
    return {
      ok: false,
      detail: "WhatsApp phone number or CallMeBot API key is not configured.",
    };
  }

  const endpoint = new URL("https://api.callmebot.com/whatsapp.php");
  endpoint.searchParams.set("phone", cleanPhone);
  endpoint.searchParams.set("text", params.message);
  endpoint.searchParams.set("apikey", cleanKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const res = await fetch(endpoint.toString(), {
      method: "GET",
      signal: controller.signal,
    });
    const body = (await res.text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

    if (!res.ok) {
      return {
        ok: false,
        detail: `CallMeBot HTTP ${res.status}: ${body.slice(0, 180)}`,
      };
    }

    const lower = body.toLowerCase();
    if (
      lower.includes("invalid") ||
      lower.includes("error") ||
      lower.includes("not registered") ||
      lower.includes("incorrect") ||
      lower.includes("missing")
    ) {
      return {
        ok: false,
        detail: body.slice(0, 220) || "CallMeBot rejected the request.",
      };
    }

    return {
      ok: true,
      detail: body.slice(0, 180) || "WhatsApp message queued via CallMeBot",
    };
  } catch (err) {
    return {
      ok: false,
      detail:
        err instanceof Error
          ? `CallMeBot network error: ${err.message}`
          : "CallMeBot request failed",
    };
  } finally {
    clearTimeout(timeout);
  }
}
