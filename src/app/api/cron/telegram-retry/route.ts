import { NextRequest, NextResponse } from "next/server";
import { logSafeError } from "@/lib/safe-log";
import { getValidatedCronSecret } from "@/lib/secrets";
import { processTelegramRetryQueue } from "@/modules/telegram/queue";
import { verifySecretToken } from "@/modules/telegram/webhook";

function isAuthorizedCron(request: NextRequest): boolean {
  const secret = getValidatedCronSecret();
  if (!secret) return false;
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return false;
  const token = authHeader.slice("Bearer ".length).trim();
  return verifySecretToken(token, secret);
}

async function handleRetry(request: NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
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
