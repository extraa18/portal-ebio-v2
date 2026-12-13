import { NextRequest, NextResponse } from "next/server";
import { logSafeError } from "@/lib/safe-log";
import { authorizeCronRequest } from "@/lib/secrets";
import { processTelegramRetryQueue } from "@/modules/telegram/queue";

async function handleRetry(request: NextRequest) {
  const auth = authorizeCronRequest(request);
  if (!auth.ok) {
    return NextResponse.json(
      { ok: false, code: auth.code, message: auth.message },
      { status: auth.status, headers: { "Cache-Control": "no-store" } },
    );
  }

  try {
    const summary = await processTelegramRetryQueue({ limit: 25 });
    return NextResponse.json({ ok: true, ...summary });
  } catch (err) {
    logSafeError("[cron/telegram-retry] Failed:", err);
    return NextResponse.json(
      { ok: false, message: "Cron antrean Telegram gagal dijalankan." },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  return handleRetry(request);
}

export async function POST(request: NextRequest) {
  return handleRetry(request);
}
