import { NextResponse, type NextRequest } from "next/server";
import { extractClientIp, hashIp } from "@/lib/ip";
import { checkRateLimit } from "@/lib/rate-limit";
import { logSafeError } from "@/lib/safe-log";
import { isServerConfigError } from "@/lib/secrets";
import { checkSlugAvailability } from "@/modules/shortener/service";

/**
 * GET /api/shortener/check?slug=webinar-2026
 * Real-time alias availability check (rate-limited per ip_hash).
 */
export async function GET(request: NextRequest) {
  const rawSlug = request.nextUrl.searchParams.get("slug") ?? "";

  try {
    const ipHash = hashIp(extractClientIp(request.headers));
    const rate = await checkRateLimit({
      namespace: "shortener:check",
      identifier: ipHash,
      limit: 60,
      windowSeconds: 60,
    });

    if (!rate.allowed) {
      return NextResponse.json(
        {
          available: false,
          code: "RATE_LIMITED",
          message: `Terlalu banyak pengecekan alias. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
        },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        },
      );
    }

    const result = await checkSlugAvailability(rawSlug);
    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (isServerConfigError(error)) {
      return NextResponse.json(
        { available: false, code: error.code, message: error.message },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    logSafeError("[GET /api/shortener/check] Failed to check slug availability:", error);
    return NextResponse.json(
      {
        available: false,
        code: "SERVER_ERROR",
        message: "Gagal memeriksa ketersediaan alias saat ini. Coba lagi sebentar.",
      },
      { status: 500 },
    );
  }
}
