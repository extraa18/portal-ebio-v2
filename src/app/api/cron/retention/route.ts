import { NextRequest, NextResponse } from "next/server";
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
    return NextResponse.json({ ok: true, summary });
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
