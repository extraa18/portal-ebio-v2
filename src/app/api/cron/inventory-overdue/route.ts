import { NextRequest, NextResponse } from "next/server";
import { logSafeError } from "@/lib/safe-log";
import { getValidatedCronSecret, pingHealthcheckUrl } from "@/lib/secrets";
import { sendOverdueInventoryReminders } from "@/modules/inventory/service";
import { getConfiguredPortalOrigin, processTelegramRetryQueue } from "@/modules/telegram/queue";
import { verifySecretToken } from "@/modules/telegram/webhook";

function isAuthorizedCron(request: NextRequest): boolean {
  const secret = getValidatedCronSecret();
  if (!secret) return false;
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return false;
  const token = authHeader.slice("Bearer ".length).trim();
  return verifySecretToken(token, secret);
}

async function handleOverdue(request: NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  try {
    const origin = getConfiguredPortalOrigin(request.nextUrl.origin);
    const summary = await sendOverdueInventoryReminders(origin);

    // Piggyback Telegram retry queue on the daily Vercel Hobby cron so failed notifications
    // automatically self-heal without consuming an extra cron slot (DEC-019).
    let telegramRetry: Awaited<ReturnType<typeof processTelegramRetryQueue>> | null = null;
    try {
      telegramRetry = await processTelegramRetryQueue({ limit: 25 });
    } catch (retryErr) {
      logSafeError("[cron/inventory-overdue] Piggyback Telegram retry failed:", retryErr);
    }

    const healthcheckPinged = await pingHealthcheckUrl(process.env.HEALTHCHECK_OVERDUE_PING_URL);

    return NextResponse.json({ ok: true, ...summary, telegramRetry, healthcheckPinged });
  } catch (err) {
    logSafeError("[cron/inventory-overdue] Failed:", err);
    return NextResponse.json(
      { ok: false, message: "Cron pengingat inventaris gagal dijalankan." },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  return handleOverdue(request);
}

export async function POST(request: NextRequest) {
  return handleOverdue(request);
}
