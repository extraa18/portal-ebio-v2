import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Next.js 16 Proxy for refreshing Supabase Auth session cookies on admin/auth routes.
 * Deliberately scoped away from public pages and root shortlink redirects (/[slug])
 * so shortlink redirects stay well under 200ms without auth round-trips.
 */
export async function proxy(request: NextRequest) {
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
  matcher: ["/admin/:path*", "/auth/:path*", "/akses-ditolak", "/dev/:path*"],
};
