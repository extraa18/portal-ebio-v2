import { NextRequest, NextResponse } from "next/server";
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
    // Log error but return HTTP 200 so Telegram does not infinitely redeliver a poison update
    console.error("[POST /api/telegram/webhook] Error handling update:", error);
  }

  return NextResponse.json({ ok: true });
}
