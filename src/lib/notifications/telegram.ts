export interface TelegramSendResult {
  ok: boolean;
  detail: string;
}

/**
 * 100% Free Optional Telegram Bot Notification Backup.
 */
export async function sendTelegramAlert(params: {
  botToken: string;
  chatId: string;
  message: string;
  mintUrl?: string;
}): Promise<TelegramSendResult> {
  const token = params.botToken.trim();
  const chatId = params.chatId.trim();

  if (!token || !chatId) {
    return {
      ok: false,
      detail: "Telegram Bot Token or Chat ID is not configured.",
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  try {
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text: params.message,
      disable_web_page_preview: false,
    };

    if (params.mintUrl) {
      payload.reply_markup = {
        inline_keyboard: [
          [{ text: "🔥 Open NFT Mint Link", url: params.mintUrl }],
        ],
      };
    }

    const res = await fetch(
      `https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      }
    );

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      description?: string;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        detail: data.description || `Telegram HTTP ${res.status}`,
      };
    }

    return { ok: true, detail: "Sent via Telegram Bot API" };
  } catch (err) {
    return {
      ok: false,
      detail:
        err instanceof Error
          ? `Telegram error: ${err.message}`
          : "Telegram request failed",
    };
  } finally {
    clearTimeout(timeout);
  }
}
