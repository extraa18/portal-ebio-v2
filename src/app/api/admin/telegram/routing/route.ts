import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { getTelegramWebhookSecret, isTelegramConfigured } from "@/modules/telegram/client";
import {
  getTelegramRouting,
  listRecentTelegramNotifications,
  saveTelegramRouting,
} from "@/modules/telegram/queue";
import { telegramRoutingMapSchema } from "@/modules/telegram/types";

function authErrorResponse(err: unknown) {
  const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
  if (code === "AUTH_SUPER_ADMIN_REQUIRED") {
    return NextResponse.json(
      { ok: false, message: "Hanya peran Admin yang dapat mengubah pengaturan routing Telegram." },
      { status: 403 },
    );
  }
  const status = code === "AUTH_FORBIDDEN" ? 403 : 401;
  return NextResponse.json(
    { ok: false, message: "Sesi admin tidak valid. Silakan masuk ulang." },
    { status },
  );
}

export async function GET() {
  try {
    await requireAdminApi({ superAdminOnly: true });
  } catch (err) {
    return authErrorResponse(err);
  }

  const [routing, notifications] = await Promise.all([
    getTelegramRouting(),
    listRecentTelegramNotifications(25),
  ]);

  return NextResponse.json({
    ok: true,
    routing,
    notifications,
    botConfigured: isTelegramConfigured(),
    webhookSecretConfigured: Boolean(getTelegramWebhookSecret()),
  });
}

export async function PUT(request: NextRequest) {
  let adminId: number;
  try {
    const { admin } = await requireAdminApi({ superAdminOnly: true });
    adminId = admin.id;
  } catch (err) {
    return authErrorResponse(err);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Format data routing tidak valid." },
      { status: 400 },
    );
  }

  const parsed = telegramRoutingMapSchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json(
      {
        ok: false,
        message: first?.message ?? "Periksa kembali format Chat ID dan Thread ID.",
      },
      { status: 400 },
    );
  }

  await saveTelegramRouting(parsed.data, adminId);
  return NextResponse.json({
    ok: true,
    routing: parsed.data,
    message: "Pengaturan routing Telegram berhasil disimpan.",
  });
}
