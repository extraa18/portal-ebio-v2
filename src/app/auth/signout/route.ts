import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Signs out the current admin session via POST to prevent CSRF logout attacks.
 */
export async function POST(request: NextRequest) {
  const requestUrl = new URL(request.url);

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
