import { after, NextRequest, NextResponse } from "next/server";
import { extractClientIp, hashIp } from "@/lib/ip";
import { checkRateLimit } from "@/lib/rate-limit";
import { SURAT_FORM_CONFIG } from "@/modules/forms/configs/surat";
import { validateFormSubmission } from "@/modules/forms/validators";
import { processTelegramRetryQueue } from "@/modules/telegram/queue";
import {
  createServiceTicket,
  getDynamicOptionsForForm,
  verifyTurnstileIfConfigured,
} from "@/modules/tickets/service";

interface SubmitSuratBody {
  values?: Record<string, unknown>;
  _hp?: unknown;
  turnstileToken?: unknown;
}

export async function POST(request: NextRequest) {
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

    let body: SubmitSuratBody;
    try {
      body = (await request.json()) as SubmitSuratBody;
    } catch {
      return NextResponse.json(
        { ok: false, message: "Format data pengajuan tidak valid." },
        { status: 400 },
      );
    }

    // Silent honeypot check: bots filling hidden `_hp` field are rejected without storing a ticket
    if (typeof body._hp === "string" && body._hp.trim().length > 0) {
      return NextResponse.json(
        { ok: false, message: "Pengajuan tidak dapat diproses. Silakan muat ulang halaman." },
        { status: 400 },
      );
    }

    const turnstileToken =
      typeof body.turnstileToken === "string" ? body.turnstileToken : undefined;
    const turnstileResult = await verifyTurnstileIfConfigured(turnstileToken, rawIp ?? undefined);
    if (!turnstileResult.ok) {
      return NextResponse.json({ ok: false, message: turnstileResult.message }, { status: 400 });
    }

    if (!body.values || typeof body.values !== "object" || Array.isArray(body.values)) {
      return NextResponse.json(
        { ok: false, message: "Data formulir belum lengkap." },
        { status: 400 },
      );
    }

    const dynamicOptions = await getDynamicOptionsForForm(SURAT_FORM_CONFIG);
    const validation = validateFormSubmission(SURAT_FORM_CONFIG, body.values, dynamicOptions);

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
      config: SURAT_FORM_CONFIG,
      validatedData: validation.data,
      origin,
    });

    if (result.telegramNotificationId) {
      const notifId = result.telegramNotificationId;
      after(async () => {
        try {
          await processTelegramRetryQueue({ onlyId: notifId });
        } catch (err) {
          console.error("[POST /api/tickets/surat] Async Telegram send failed:", err);
        }
      });
    }

    return NextResponse.json(
      {
        ok: true,
        result,
        warnings: validation.warnings,
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("[POST /api/tickets/surat] Failed to create ticket:", error);
    return NextResponse.json(
      {
        ok: false,
        message: "Terjadi kendala saat menyimpan pengajuan surat. Coba beberapa saat lagi.",
      },
      { status: 500 },
    );
  }
}
