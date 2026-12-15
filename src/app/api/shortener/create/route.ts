import { NextResponse, type NextRequest } from "next/server";
import { extractClientIp, hashIp } from "@/lib/ip";
import { scheduleGlobalQuotaAlertIfNeeded } from "@/lib/quota-alert";
import { checkGlobalHourlyQuota, checkRateLimit } from "@/lib/rate-limit";
import { logSafeError } from "@/lib/safe-log";
import { isServerConfigError } from "@/lib/secrets";
import { isHoneypotTriggered } from "@/lib/text-sanitize";
import { createShortlink } from "@/modules/shortener/service";
import { createShortlinkPayloadSchema } from "@/modules/shortener/validation";

/**
 * POST /api/shortener/create
 * Public shortlink creation endpoint with server-side Zod validation,
 * blocked-domain / anti-loop / reserved-slug checks, and Postgres rate limiting.
 */
export async function POST(request: NextRequest) {
  try {
    const ipHash = hashIp(extractClientIp(request.headers));
    const rate = await checkRateLimit({
      namespace: "shortener:create",
      identifier: ipHash,
      limit: 15,
      windowSeconds: 300, // 15 shortlinks per 5 minutes per IP hash
    });

    if (!rate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          message: `Batas pembuatan tautan tercapai. Tunggu ${rate.retryAfterSeconds} detik sebelum mencoba lagi.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        },
      );
    }

    const globalQuota = await checkGlobalHourlyQuota("shortener");
    scheduleGlobalQuotaAlertIfNeeded("shortener", globalQuota);
    if (!globalQuota.allowed) {
      return NextResponse.json(
        { ok: false, message: globalQuota.message },
        {
          status: 429,
          headers: { "Retry-After": String(globalQuota.retryAfterSeconds) },
        },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { ok: false, message: "Format data permintaan tidak valid." },
        { status: 400 },
      );
    }

    if (
      body &&
      typeof body === "object" &&
      !Array.isArray(body) &&
      isHoneypotTriggered((body as { _hp?: unknown })._hp)
    ) {
      return NextResponse.json(
        { ok: false, message: "Permintaan tidak dapat diproses. Silakan muat ulang halaman." },
        { status: 400 },
      );
    }

    const parsed = createShortlinkPayloadSchema.safeParse(body);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          ok: false,
          field: firstIssue?.path[0] ? String(firstIssue.path[0]) : undefined,
          message: firstIssue?.message ?? "Data form belum lengkap atau belum valid.",
        },
        { status: 400 },
      );
    }

    const result = await createShortlink({
      targetUrl: parsed.data.targetUrl,
      customSlug: parsed.data.customSlug || undefined,
      title: parsed.data.title || undefined,
      expiresAt: parsed.data.expiresAt ?? null,
      creatorIpHash: ipHash,
      requestHost: request.headers.get("host"),
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          field: result.field,
          message: result.message,
        },
        { status: result.status },
      );
    }

    const origin = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") || request.nextUrl.origin;

    return NextResponse.json(
      {
        ok: true,
        link: {
          id: result.link.id,
          slug: result.link.slug,
          shortUrl: `${origin}/${result.link.slug}`,
          targetUrl: result.link.targetUrl,
          title: result.link.title,
          expiresAt: result.link.expiresAt ? result.link.expiresAt.toISOString() : null,
          createdAt: result.link.createdAt.toISOString(),
        },
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (error) {
    if (isServerConfigError(error)) {
      return NextResponse.json(
        { ok: false, code: error.code, message: error.message },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    logSafeError("[POST /api/shortener/create] Failed to create shortlink:", error);
    return NextResponse.json(
      {
        ok: false,
        message: "Terjadi kendala saat membuat tautan pendek. Silakan coba beberapa saat lagi.",
      },
      { status: 500 },
    );
  }
}
