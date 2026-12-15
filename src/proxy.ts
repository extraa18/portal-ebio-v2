import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import {
  TRACK_NOT_FOUND_DOCUMENT_HTML,
  TRACK_SERVICE_UNAVAILABLE_DOCUMENT_HTML,
} from "@/components/lacak/track-not-found-html";
import { safeDecodeURIComponent } from "@/lib/date-utils";
import { extractClientIp, hashIp } from "@/lib/ip";
import { checkRateLimit, getRateLimitStatuses } from "@/lib/rate-limit";
import { logSafeError } from "@/lib/safe-log";
import { isServerConfigError } from "@/lib/secrets";
import { doesPublicTrackingTicketExist } from "@/modules/tickets/service";

const TRACK_NOT_FOUND_LIMIT = 30; // Campus Wi-Fi / CGNAT friendly anti-enumeration cap (DEC-023 / DEC-024)
const TRACK_OK_LIMIT = 60; // Generous cap for legitimate CGNAT / campus Wi-Fi lookups
const TRACK_WINDOW_SECONDS = 300; // 5 minutes

function formatWaitDurationId(seconds: number): string {
  if (seconds >= 60) {
    const mins = Math.ceil(seconds / 60);
    return `sekitar ${mins} menit (${seconds} detik)`;
  }
  return `${seconds} detik`;
}

const TRACK_PRIVACY_HEADERS: Record<string, string> = {
  "Cache-Control": "no-store, private",
  "Referrer-Policy": "no-referrer",
  "X-Robots-Tag": "noindex, nofollow",
};

const TRACK_DIRECT_SECURITY_HEADERS: Record<string, string> = {
  "Content-Security-Policy": "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  "X-Frame-Options": "DENY",
  "X-Content-Type-Options": "nosniff",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
  "Cross-Origin-Opener-Policy": "same-origin-allow-popups",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function applyTrackPrivacyHeaders(response: NextResponse): NextResponse {
  for (const [key, value] of Object.entries(TRACK_PRIVACY_HEADERS)) {
    response.headers.set(key, value);
  }
  return response;
}

function buildTrackUnavailableResponse(): NextResponse {
  return applyTrackPrivacyHeaders(
    new NextResponse(TRACK_SERVICE_UNAVAILABLE_DOCUMENT_HTML, {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        ...TRACK_DIRECT_SECURITY_HEADERS,
      },
    }),
  );
}

/**
 * Handles `/lacak/*` without touching Supabase Auth (no auth round-trip):
 * - Enforces split per-IP rate limits (`public:track:not_found` 30/5m vs `public:track:ok` 60/5m)
 * - Returns a frozen static HTML 404 body directly (without internal URL rewrite) for all
 *   invalid/missing slugs so the response body never depends on the requested path (F-15)
 * - Always applies `Cache-Control: no-store, private`, `Referrer-Policy: no-referrer`, and `X-Robots-Tag: noindex, nofollow`.
 */
async function handlePublicTrackProxy(request: NextRequest): Promise<NextResponse> {
  const pathname = request.nextUrl.pathname;

  if (!process.env.DATABASE_URL) {
    return applyTrackPrivacyHeaders(NextResponse.next({ request }));
  }

  const rawIp = extractClientIp(request.headers);
  let ipHash: string;
  try {
    ipHash = hashIp(rawIp);
  } catch (err) {
    if (!isServerConfigError(err)) {
      logSafeError("[proxy/lacak] Unexpected error hashing client IP:", err);
    }
    return buildTrackUnavailableResponse();
  }

  try {
    const [notFoundStatus, okStatus] = await getRateLimitStatuses([
      {
        namespace: "public:track:not_found",
        identifier: ipHash,
        limit: TRACK_NOT_FOUND_LIMIT,
        windowSeconds: TRACK_WINDOW_SECONDS,
      },
      {
        namespace: "public:track:ok",
        identifier: ipHash,
        limit: TRACK_OK_LIMIT,
        windowSeconds: TRACK_WINDOW_SECONDS,
      },
    ]);

    if ((notFoundStatus && !notFoundStatus.allowed) || (okStatus && !okStatus.allowed)) {
      const retryAfter = Math.max(
        notFoundStatus?.retryAfterSeconds ?? 0,
        okStatus?.retryAfterSeconds ?? 0,
        1,
      );
      const waitText = formatWaitDurationId(retryAfter);
      return applyTrackPrivacyHeaders(
        new NextResponse(
          `Terlalu banyak percobaan pelacakan dari jaringan ini dalam waktu singkat. Silakan coba lagi dalam ${waitText}. Pastikan kamu membuka tautan lacak lengkap dari pesan WhatsApp.`,
          {
            status: 429,
            headers: {
              "Content-Type": "text/plain; charset=utf-8",
              "Retry-After": String(retryAfter),
              ...TRACK_DIRECT_SECURITY_HEADERS,
            },
          },
        ),
      );
    }

    const rawSegment = pathname.slice("/lacak/".length);
    const decodedSegment =
      rawSegment && !rawSegment.includes("/") ? safeDecodeURIComponent(rawSegment) : null;
    const exists = decodedSegment ? await doesPublicTrackingTicketExist(decodedSegment) : false;

    if (!exists) {
      await checkRateLimit({
        namespace: "public:track:not_found",
        identifier: ipHash,
        limit: TRACK_NOT_FOUND_LIMIT,
        windowSeconds: TRACK_WINDOW_SECONDS,
      });

      return applyTrackPrivacyHeaders(
        new NextResponse(TRACK_NOT_FOUND_DOCUMENT_HTML, {
          status: 404,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            ...TRACK_DIRECT_SECURITY_HEADERS,
          },
        }),
      );
    }

    await checkRateLimit({
      namespace: "public:track:ok",
      identifier: ipHash,
      limit: TRACK_OK_LIMIT,
      windowSeconds: TRACK_WINDOW_SECONDS,
    });

    return applyTrackPrivacyHeaders(NextResponse.next({ request }));
  } catch (err) {
    logSafeError("[proxy/lacak] Database error while processing tracking request:", err);
    return buildTrackUnavailableResponse();
  }
}

/**
 * Next.js 16 Proxy:
 * - Protects `/lacak/*` with split enumeration-resistant rate limits & privacy headers (F-15)
 * - Refreshes Supabase Auth session cookies on admin/auth routes (`/admin/*`, `/auth/*`, `/akses-ditolak`, `/dev/*`)
 * - Deliberately scoped away from root shortlink redirects (`/[slug]`) so redirects stay <200ms.
 */
export async function proxy(request: NextRequest) {
  if (request.nextUrl.pathname.startsWith("/lacak/")) {
    return handlePublicTrackProxy(request);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabasePublishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  // Allow local preview of public pages / login error notice before .env.local is populated
  if (!supabaseUrl || !supabasePublishableKey) {
    return NextResponse.next({ request });
  }

  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(supabaseUrl, supabasePublishableKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        supabaseResponse = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => {
          supabaseResponse.cookies.set(name, value, options);
        });
      },
    },
  });

  // Verify & refresh session cookies locally via JWKS (`getClaims`) without a blocking
  // HTTPS roundtrip to Supabase Auth on every admin tab switch (DEC-018).
  await supabase.auth.getClaims();

  return supabaseResponse;
}

export const config = {
  matcher: ["/admin/:path*", "/auth/:path*", "/akses-ditolak", "/dev/:path*", "/lacak/:path*"],
};
