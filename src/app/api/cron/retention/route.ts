import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { runDataRetentionCleanup } from "@/modules/admin/retention";
import { verifySecretToken } from "@/modules/telegram/webhook";

function isAuthorizedCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim() ?? null;
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return false;
  const token = authHeader.slice("Bearer ".length).trim();
  return verifySecretToken(token, secret);
}

async function handleRetention(request: NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  try {
    const summary = await runDataRetentionCleanup();

    // Dual-channel keep-alive for Supabase Free Tier: alongside Postgres pooler queries above,
    // send a lightweight 1-row PostgREST ping daily so Supabase never auto-pauses during long breaks.
    let supabaseApiKeepAlive = false;
    try {
      const supabase = createSupabaseAdminClient();
      const { error } = await supabase.from("settings").select("key").limit(1);
      supabaseApiKeepAlive = !error;
    } catch (pingErr) {
      console.error("[cron/retention] Supabase REST keep-alive ping failed:", pingErr);
    }

    return NextResponse.json({ ok: true, summary, supabaseApiKeepAlive });
  } catch (err) {
    console.error("[cron/retention] Failed:", err);
    return NextResponse.json(
      { ok: false, message: "Cron retensi data gagal dijalankan." },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  return handleRetention(request);
}

export async function POST(request: NextRequest) {
  return handleRetention(request);
}
