import { NextRequest, NextResponse } from "next/server";
import { logSafeError } from "@/lib/safe-log";
import type { TelegramUpdate } from "@/modules/telegram/types";
import {
  processTelegramWebhookUpdate,
  verifyTelegramWebhookHeader,
} from "@/modules/telegram/webhook";

/**
 * POST /api/telegram/webhook
 * Receives Telegram Bot API updates (inline button callbacks + /status, /id, /bantuan commands).
 * Strictly verifies `X-Telegram-Bot-Api-Secret-Token` against `TELEGRAM_WEBHOOK_SECRET`.
 */
export async function POST(request: NextRequest) {
  const providedSecret = request.headers.get("x-telegram-bot-api-secret-token");
  if (!verifyTelegramWebhookHeader(providedSecret)) {
    return NextResponse.json({ ok: false, message: "Unauthorized webhook." }, { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: false, message: "Invalid JSON payload." }, { status: 400 });
  }

  try {
    await processTelegramWebhookUpdate(update, request.nextUrl.origin);
  } catch (error) {
    // Log sanitized error (zero chat_id/payload/token) and return HTTP 200 so Telegram stops redelivering poison updates
    logSafeError("[POST /api/telegram/webhook] Error handling update:", error);
  }

  return NextResponse.json({ ok: true });
}
