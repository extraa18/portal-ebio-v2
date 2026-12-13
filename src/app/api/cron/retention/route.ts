import { NextRequest, NextResponse } from "next/server";
import { logSafeError } from "@/lib/safe-log";
import { getValidatedCronSecret, pingHealthcheckUrl } from "@/lib/secrets";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { runDataRetentionCleanup } from "@/modules/admin/retention";
import { verifySecretToken } from "@/modules/telegram/webhook";

function isAuthorizedCron(request: NextRequest): boolean {
  const secret = getValidatedCronSecret();
  if (!secret) return false;
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return false;
  const token = authHeader.slice("Bearer ".length).trim();
  return verifySecretToken(token, secret);
}

async function parseDryRunFlag(request: NextRequest): Promise<boolean> {
  const param = request.nextUrl.searchParams.get("dryRun")?.trim().toLowerCase();
  if (param === "true" || param === "1") return true;
  if (param === "false" || param === "0") return false;
  if (request.method === "POST") {
    try {
      const body = (await request.json()) as { dryRun?: unknown };
      if (typeof body?.dryRun === "boolean") return body.dryRun;
    } catch {
      // Ignore empty or non-JSON body
    }
  }
  return false;
}

async function handleRetention(request: NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  try {
    const requestedDryRun = await parseDryRunFlag(request);
    const summary = await runDataRetentionCleanup({ dryRun: requestedDryRun, source: "cron" });

    // Dual-channel keep-alive for Supabase Free Tier: alongside Postgres pooler queries above,
    // send a lightweight 1-row PostgREST ping daily so Supabase never auto-pauses during long breaks.
    let supabaseApiKeepAlive = false;
    try {
      const supabase = createSupabaseAdminClient();
      const { error } = await supabase.from("settings").select("key").limit(1);
      supabaseApiKeepAlive = !error;
    } catch (pingErr) {
      logSafeError("[cron/retention] Supabase REST keep-alive ping failed:", pingErr);
    }

    const healthcheckPinged = await pingHealthcheckUrl(process.env.HEALTHCHECK_RETENTION_PING_URL);

    return NextResponse.json({
      ok: true,
      dryRun: summary.dryRun,
      dryRunOnlyActive: summary.dryRunOnlyEnforced,
      summary,
      supabaseApiKeepAlive,
      healthcheckPinged,
    });
  } catch (err) {
    logSafeError("[cron/retention] Failed:", err);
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
