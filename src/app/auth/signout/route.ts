import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Verifies that `POST /auth/signout` originates from the same origin (F-28)
 * using Fetch Metadata (`Sec-Fetch-Site`) and `Origin` (with `Referer` fallback).
 */
function isSameOriginSignoutRequest(request: NextRequest, requestUrl: URL): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    return false;
  }

  const allowedOrigins = new Set<string>([requestUrl.origin.toLowerCase()]);
  const configuredAppUrl = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configuredAppUrl) {
    try {
      allowedOrigins.add(new URL(configuredAppUrl).origin.toLowerCase());
    } catch {
      // Ignore malformed NEXT_PUBLIC_APP_URL
    }
  }

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host")?.trim();
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
    requestUrl.protocol.replace(":", "");
  if (host && proto) {
    allowedOrigins.add(`${proto}://${host}`.toLowerCase());
  }

  const originHeader = request.headers.get("origin")?.trim();
  if (originHeader) {
    if (originHeader.toLowerCase() === "null") {
      return false;
    }
    try {
      return allowedOrigins.has(new URL(originHeader).origin.toLowerCase());
    } catch {
      return false;
    }
  }

  const refererHeader = request.headers.get("referer")?.trim();
  if (refererHeader) {
    try {
      return allowedOrigins.has(new URL(refererHeader).origin.toLowerCase());
    } catch {
      return false;
    }
  }

  return secFetchSite === "same-origin";
}

/**
 * Signs out the current admin session via same-origin POST to prevent CSRF logout attacks (F-28).
 */
export async function POST(request: NextRequest) {
  const requestUrl = new URL(request.url);

  if (!isSameOriginSignoutRequest(request, requestUrl)) {
    return NextResponse.json(
      { ok: false, message: "Permintaan keluar lintas-origin ditolak." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  }

  const response = NextResponse.redirect(
    new URL("/admin/login?signed_out=1", requestUrl.origin),
    303,
  );
  // Clear auth cookies and cached authenticated views cleanly on shared org devices
  response.headers.set("Clear-Site-Data", '"cookies", "cache"');
  return response;
}
