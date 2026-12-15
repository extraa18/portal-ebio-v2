import { after, NextRequest, NextResponse } from "next/server";
import { extractClientIp, hashIp } from "@/lib/ip";
import { scheduleGlobalQuotaAlertIfNeeded } from "@/lib/quota-alert";
import { checkGlobalHourlyQuota, checkRateLimit } from "@/lib/rate-limit";
import { logSafeError } from "@/lib/safe-log";
import { isServerConfigError } from "@/lib/secrets";
import { getSettingValue } from "@/lib/settings";
import { isHoneypotTriggered } from "@/lib/text-sanitize";
import type { FormOptionItem } from "@/modules/forms/types";
import { createInventoryLoan } from "@/modules/inventory/service";
import { createLoanSchema } from "@/modules/inventory/types";
import { processTelegramOpportunisticAfterSubmit } from "@/modules/telegram/queue";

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
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
      );
    }

    const globalQuota = await checkGlobalHourlyQuota("tickets");
    scheduleGlobalQuotaAlertIfNeeded("tickets", globalQuota);
    if (!globalQuota.allowed) {
      return NextResponse.json(
        { ok: false, message: globalQuota.message },
        { status: 429, headers: { "Retry-After": String(globalQuota.retryAfterSeconds) } },
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { ok: false, message: "Format data peminjaman tidak valid." },
        { status: 400 },
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { ok: false, message: "Format data peminjaman tidak valid." },
        { status: 400 },
      );
    }

    if (isHoneypotTriggered(body._hp)) {
      return NextResponse.json(
        { ok: false, message: "Pengajuan tidak dapat diproses. Silakan muat ulang halaman." },
        { status: 400 },
      );
    }

    const parsed = createLoanSchema.safeParse(body);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      return NextResponse.json(
        {
          ok: false,
          field: first?.path[0] ? String(first.path[0]) : undefined,
          message: first?.message ?? "Periksa kembali isian peminjaman.",
        },
        { status: 400 },
      );
    }

    // Validate department against active `settings.departments`
    const departments = await getSettingValue<FormOptionItem[]>("departments", []);
    const activeDepts = departments.filter((d) => d.active !== false).map((d) => d.value);
    if (activeDepts.length > 0 && !activeDepts.includes(parsed.data.department)) {
      return NextResponse.json(
        { ok: false, field: "department", message: "Pilihan departemen tidak valid." },
        { status: 400 },
      );
    }

    const configuredOrigin = process.env.NEXT_PUBLIC_APP_URL?.trim();
    const origin =
      configuredOrigin && configuredOrigin.startsWith("http")
        ? configuredOrigin
        : request.nextUrl.origin;

    const outcome = await createInventoryLoan({
      ...parsed.data,
      origin,
    });

    if (!outcome.ok) {
      return NextResponse.json(
        { ok: false, field: outcome.field, message: outcome.message },
        { status: outcome.status },
      );
    }

    const notifId = outcome.result.telegramNotificationId;
    after(async () => {
      try {
        await processTelegramOpportunisticAfterSubmit(notifId);
      } catch (err) {
        logSafeError("[POST /api/inventory/loans] Async Telegram delivery failed:", err);
      }
    });

    return NextResponse.json({ ok: true, result: outcome.result }, { status: 201 });
  } catch (err) {
    if (isServerConfigError(err)) {
      return NextResponse.json(
        { ok: false, code: err.code, message: err.message },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    logSafeError("[POST /api/inventory/loans] Unexpected error:", err);
    return NextResponse.json(
      { ok: false, message: "Terjadi kendala saat menyimpan peminjaman. Coba beberapa saat lagi." },
      { status: 500 },
    );
  }
}
