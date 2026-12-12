import { NextRequest, NextResponse } from "next/server";
import { sendOverdueInventoryReminders } from "@/modules/inventory/service";
import { getConfiguredPortalOrigin } from "@/modules/telegram/queue";
import { verifySecretToken } from "@/modules/telegram/webhook";

function isAuthorizedCron(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim() ?? null;
  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) return false;
  const token = authHeader.slice("Bearer ".length).trim();
  return verifySecretToken(token, secret);
}

async function handleOverdue(request: NextRequest) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ ok: false, message: "Unauthorized." }, { status: 401 });
  }

  const origin = getConfiguredPortalOrigin(request.nextUrl.origin);
  const summary = await sendOverdueInventoryReminders(origin);
  return NextResponse.json({ ok: true, ...summary });
}

export async function GET(request: NextRequest) {
  return handleOverdue(request);
}

export async function POST(request: NextRequest) {
  return handleOverdue(request);
}
