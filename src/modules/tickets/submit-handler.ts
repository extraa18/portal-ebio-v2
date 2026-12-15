import { after, NextRequest, NextResponse } from "next/server";
import { extractClientIp, hashIp } from "@/lib/ip";
import { scheduleGlobalQuotaAlertIfNeeded } from "@/lib/quota-alert";
import { checkGlobalHourlyQuota, checkRateLimit } from "@/lib/rate-limit";
import { logSafeError } from "@/lib/safe-log";
import { isServerConfigError } from "@/lib/secrets";
import { isHoneypotTriggered } from "@/lib/text-sanitize";
import type { ServiceFormConfig } from "@/modules/forms/types";
import { validateFormSubmission } from "@/modules/forms/validators";
import { processTelegramOpportunisticAfterSubmit } from "@/modules/telegram/queue";
import { createServiceTicket, getDynamicOptionsForForm } from "./service";

interface SubmitTicketBody {
  values?: Record<string, unknown>;
  _hp?: unknown;
}

/**
 * Shared server-side POST handler for config-driven SOP ticket forms (`surat`, `desain`, `konsul`).
 * Enforces Postgres IP-hash rate limiting, silent honeypot, dynamic-settings
 * Zod validation, atomic ticket creation, and non-blocking `after()` Telegram dispatch.
 */
export async function handleServiceTicketPost(
  request: NextRequest,
  config: ServiceFormConfig,
): Promise<NextResponse> {
  try {
    const rawIp = extractClientIp(request.headers);
    const ipHash = hashIp(rawIp);

    const rate = await checkRateLimit({
      namespace: "sop:submit",
      identifier: ipHash,
      limit: 10,
      windowSeconds: 600,
    });

    if (!rate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          message: `Terlalu banyak pengajuan dalam waktu singkat. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        },
      );
    }

    const globalQuota = await checkGlobalHourlyQuota("tickets");
    scheduleGlobalQuotaAlertIfNeeded("tickets", globalQuota);
    if (!globalQuota.allowed) {
      return NextResponse.json(
        { ok: false, message: globalQuota.message },
        {
          status: 429,
          headers: { "Retry-After": String(globalQuota.retryAfterSeconds) },
        },
      );
    }

    let body: SubmitTicketBody;
    try {
      body = (await request.json()) as SubmitTicketBody;
    } catch {
      return NextResponse.json(
        { ok: false, message: "Format data pengajuan tidak valid." },
        { status: 400 },
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, message: "Format data pengajuan tidak valid." },
        { status: 400 },
      );
    }

    if (isHoneypotTriggered(body._hp)) {
      return NextResponse.json(
        { ok: false, message: "Pengajuan tidak dapat diproses. Silakan muat ulang halaman." },
        { status: 400 },
      );
    }

    if (!body.values || typeof body.values !== "object" || Array.isArray(body.values)) {
      return NextResponse.json(
        { ok: false, message: "Data formulir belum lengkap." },
        { status: 400 },
      );
    }

    const dynamicOptions = await getDynamicOptionsForForm(config);
    const validation = validateFormSubmission(config, body.values, dynamicOptions);

    if (!validation.ok) {
      return NextResponse.json(
        {
          ok: false,
          message: validation.message,
          fieldErrors: validation.fieldErrors,
        },
        { status: 400 },
      );
    }

    const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL?.trim();
    const origin =
      configuredOrigin && configuredOrigin.startsWith("http")
        ? configuredOrigin
        : request.nextUrl.origin;

    const result = await createServiceTicket({
      config,
      validatedData: validation.data,
      origin,
    });

    const notifId = result.telegramNotificationId;
    after(async () => {
      try {
        await processTelegramOpportunisticAfterSubmit(notifId);
      } catch (err) {
        logSafeError(`[POST /api/tickets/${config.slug}] Async Telegram send failed:`, err);
      }
    });

    return NextResponse.json(
      {
        ok: true,
        result,
        warnings: validation.warnings,
      },
      { status: 201 },
    );
  } catch (error) {
    if (isServerConfigError(error)) {
      return NextResponse.json(
        { ok: false, code: error.code, message: error.message },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    logSafeError(`[POST /api/tickets/${config.slug}] Failed to create ticket:`, error);
    return NextResponse.json(
      {
        ok: false,
        message: `Terjadi kendala saat menyimpan pengajuan ${config.title.toLowerCase()}. Coba beberapa saat lagi.`,
      },
      { status: 500 },
    );
  }
}
