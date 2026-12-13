import type {
  TelegramBotProfile,
  TelegramChatMember,
  TelegramInlineKeyboardMarkup,
  TelegramMessage,
  TelegramWebhookInfo,
} from "./types";

const TELEGRAM_API_BASE = "https://api.telegram.org";
const DEFAULT_TIMEOUT_MS = 8000;

export function getTelegramBotToken(): string | null {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token || token === "your-telegram-bot-token") return null;
  return token;
}

export function getTelegramWebhookSecret(): string | null {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim();
  if (!secret || secret === "replace-with-random-webhook-secret") return null;
  return secret;
}

export function isTelegramConfigured(): boolean {
  return Boolean(getTelegramBotToken());
}

/**
 * Strips any accidental bot token occurrence from error strings before storing/logging.
 */
function sanitizeErrorText(raw: string, token: string): string {
  return raw.replaceAll(token, "[REDACTED_TOKEN]").slice(0, 400);
}

export type TelegramApiResult<T> =
  | { ok: true; result: T }
  | { ok: false; error: string; errorCode?: number; retryAfterSeconds?: number };

async function telegramApiRequest<T>(
  method: string,
  payload?: Record<string, unknown>,
): Promise<TelegramApiResult<T>> {
  const token = getTelegramBotToken();
  if (!token) {
    return {
      ok: false,
      error: "TELEGRAM_BOT_TOKEN belum dikonfigurasi di environment server.",
    };
  }

  try {
    const response = await fetch(`${TELEGRAM_API_BASE}/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload ?? {}),
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
      cache: "no-store",
    });

    const data = (await response.json()) as {
      ok?: boolean;
      result?: T;
      description?: string;
      error_code?: number;
      parameters?: {
        retry_after?: number;
      };
    };

    if (!response.ok || !data.ok || data.result === undefined || data.result === null) {
      const errorCode = data.error_code ?? response.status;
      const bodyRetryAfter = data.parameters?.retry_after;
      const headerRetryAfterRaw = response.headers.get("retry-after");
      const headerRetryAfter = headerRetryAfterRaw
        ? Number.parseInt(headerRetryAfterRaw, 10)
        : Number.NaN;
      const retryAfterSeconds =
        typeof bodyRetryAfter === "number" && Number.isFinite(bodyRetryAfter) && bodyRetryAfter > 0
          ? Math.ceil(bodyRetryAfter)
          : Number.isFinite(headerRetryAfter) && headerRetryAfter > 0
            ? Math.ceil(headerRetryAfter)
            : undefined;

      return {
        ok: false,
        error: sanitizeErrorText(data.description ?? `Telegram API HTTP ${response.status}`, token),
        errorCode,
        retryAfterSeconds,
      };
    }

    return { ok: true, result: data.result };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Network error contacting Telegram API";
    return { ok: false, error: sanitizeErrorText(message, token) };
  }
}

export async function sendTelegramMessage(params: {
  chatId: string | number;
  threadId?: number | null;
  html: string;
  replyMarkup?: TelegramInlineKeyboardMarkup | null;
  disableWebPagePreview?: boolean;
}): Promise<TelegramApiResult<TelegramMessage>> {
  const payload: Record<string, unknown> = {
    chat_id: params.chatId,
    text: params.html,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: params.disableWebPagePreview ?? true },
  };

  if (typeof params.threadId === "number" && params.threadId > 0) {
    payload.message_thread_id = params.threadId;
  }

  if (params.replyMarkup) {
    payload.reply_markup = params.replyMarkup;
  }

  return telegramApiRequest<TelegramMessage>("sendMessage", payload);
}

export async function editTelegramMessage(params: {
  chatId: string | number;
  messageId: number;
  html: string;
  replyMarkup?: TelegramInlineKeyboardMarkup | null;
}): Promise<TelegramApiResult<TelegramMessage | boolean>> {
  const payload: Record<string, unknown> = {
    chat_id: params.chatId,
    message_id: params.messageId,
    text: params.html,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
  };

  if (params.replyMarkup) {
    payload.reply_markup = params.replyMarkup;
  }

  return telegramApiRequest<TelegramMessage | boolean>("editMessageText", payload);
}

export async function answerTelegramCallbackQuery(params: {
  callbackQueryId: string;
  text?: string;
  showAlert?: boolean;
}): Promise<TelegramApiResult<boolean>> {
  return telegramApiRequest<boolean>("answerCallbackQuery", {
    callback_query_id: params.callbackQueryId,
    text: params.text,
    show_alert: params.showAlert ?? false,
  });
}

export async function getTelegramChatMember(params: {
  chatId: string | number;
  userId: number;
}): Promise<TelegramApiResult<TelegramChatMember>> {
  return telegramApiRequest<TelegramChatMember>("getChatMember", {
    chat_id: params.chatId,
    user_id: params.userId,
  });
}

export async function setTelegramWebhook(params: {
  url: string;
  secretToken: string;
}): Promise<TelegramApiResult<boolean>> {
  return telegramApiRequest<boolean>("setWebhook", {
    url: params.url,
    secret_token: params.secretToken,
    allowed_updates: ["message", "callback_query"],
  });
}

export async function getTelegramWebhookInfo(): Promise<TelegramApiResult<TelegramWebhookInfo>> {
  return telegramApiRequest<TelegramWebhookInfo>("getWebhookInfo");
}

export async function getTelegramBotMe(): Promise<TelegramApiResult<TelegramBotProfile>> {
  return telegramApiRequest<TelegramBotProfile>("getMe");
}
