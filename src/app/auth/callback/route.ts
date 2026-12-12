import { NextResponse, type NextRequest } from "next/server";
import { findActiveAdminByEmail, getSafeRedirectPath } from "@/lib/auth/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Supabase Google OAuth PKCE callback handler.
 * Exchanges the authorization code for a session, immediately verifies the user's
 * email against the `admins` whitelist, and signs out non-whitelisted accounts cleanly.
 */
export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const oauthError = requestUrl.searchParams.get("error");
  const nextPath = getSafeRedirectPath(requestUrl.searchParams.get("next"), "/admin");

  if (oauthError) {
    return NextResponse.redirect(new URL("/admin/login?error=oauth_cancelled", requestUrl.origin));
  }

  if (!code) {
    return NextResponse.redirect(new URL("/admin/login?error=auth_failed", requestUrl.origin));
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

    if (exchangeError) {
      return NextResponse.redirect(new URL("/admin/login?error=auth_failed", requestUrl.origin));
    }

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user?.email) {
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL("/akses-ditolak", requestUrl.origin));
    }

    const activeAdmin = await findActiveAdminByEmail(user.email);
    if (!activeAdmin) {
      // Clear session immediately so non-whitelisted users can switch Google accounts cleanly
      await supabase.auth.signOut();
      return NextResponse.redirect(new URL("/akses-ditolak", requestUrl.origin));
    }

    return NextResponse.redirect(new URL(nextPath, requestUrl.origin));
  } catch {
    return NextResponse.redirect(new URL("/admin/login?error=server_error", requestUrl.origin));
  }
}
