import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/auth/admin";
import {
  getTelegramBotMe,
  getTelegramWebhookInfo,
  getTelegramWebhookSecret,
  isTelegramConfigured,
  sendTelegramMessage,
  setTelegramWebhook,
} from "@/modules/telegram/client";
import { escapeTelegramHtml } from "@/modules/telegram/formatter";
import {
  getConfiguredPortalOrigin,
  getTelegramNotificationStatus,
  getTelegramRouting,
  listRecentTelegramNotifications,
  processTelegramRetryQueue,
  resetNotificationForManualRetry,
} from "@/modules/telegram/queue";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("check_status") }),
  z.object({ action: z.literal("register_webhook") }),
  z.object({
    action: z.literal("send_test"),
    service: z.enum(["surat", "desain", "konsul", "inventaris"]),
    chatId: z.string().trim().optional(),
    threadId: z.union([z.number().int().positive(), z.null()]).optional(),
  }),
  z.object({
    action: z.literal("retry_queue"),
    notificationId: z.number().int().positive().optional(),
  }),
]);

const SERVICE_NAMES = {
  surat: "Permintaan Surat (SRT)",
  desain: "Request Desain (DSN)",
  konsul: "Konsul Desain (KSL)",
  inventaris: "Inventaris E-BIO (INV)",
} as const;

export async function POST(request: NextRequest) {
  let adminName: string;
  try {
    const { admin } = await requireAdminApi({ superAdminOnly: true });
    adminName = admin.name;
  } catch (err) {
    const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
    if (code === "AUTH_SUPER_ADMIN_REQUIRED") {
      return NextResponse.json(
        { ok: false, message: "Hanya peran Admin yang dapat menjalankan aksi bot Telegram." },
        { status: 403 },
      );
    }
    const status = code === "AUTH_FORBIDDEN" ? 403 : 401;
    return NextResponse.json(
      { ok: false, message: "Sesi admin tidak valid. Silakan masuk ulang." },
      { status },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Format permintaan tidak valid." },
      { status: 400 },
    );
  }

  const parsed = actionSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: "Parameter aksi Telegram tidak valid." },
      { status: 400 },
    );
  }

  const data = parsed.data;

  if (data.action === "check_status") {
    if (!isTelegramConfigured()) {
      return NextResponse.json(
        {
          ok: false,
          message: "TELEGRAM_BOT_TOKEN belum diisi di environment server (.env.local atau Vercel).",
        },
        { status: 400 },
      );
    }

    const [me, webhook] = await Promise.all([getTelegramBotMe(), getTelegramWebhookInfo()]);
    if (!me.ok) {
      return NextResponse.json(
        { ok: false, message: `Gagal terhubung ke Bot Telegram: ${me.error}` },
        { status: 502 },
      );
    }

    return NextResponse.json({
      ok: true,
      bot: me.result,
      webhook: webhook.ok ? webhook.result : null,
      message: `Terhubung ke bot @${me.result.username ?? me.result.first_name}.`,
    });
  }

  if (data.action === "register_webhook") {
    if (!isTelegramConfigured()) {
      return NextResponse.json(
        { ok: false, message: "TELEGRAM_BOT_TOKEN belum diisi di environment server." },
        { status: 400 },
      );
    }

    const secret = getTelegramWebhookSecret();
    if (!secret) {
      return NextResponse.json(
        {
          ok: false,
          message:
            "TELEGRAM_WEBHOOK_SECRET belum diisi di environment server. Isi dulu sebelum memasang webhook.",
        },
        { status: 400 },
      );
    }

    const origin = getConfiguredPortalOrigin(request.nextUrl.origin);
    if (!origin.startsWith("https://") || origin.includes("localhost")) {
      return NextResponse.json(
        {
          ok: false,
          message: `Telegram hanya menerima webhook HTTPS publik (saat ini terdeteksi: ${origin}). Buka halaman /admin/telegram di URL produksi Vercel untuk memasang webhook.`,
        },
        { status: 400 },
      );
    }

    const webhookUrl = `${origin}/api/telegram/webhook`;
    const res = await setTelegramWebhook({ url: webhookUrl, secretToken: secret });
    if (!res.ok) {
      return NextResponse.json(
        { ok: false, message: `Gagal memasang webhook: ${res.error}` },
        { status: 502 },
      );
    }

    const info = await getTelegramWebhookInfo();
    return NextResponse.json({
      ok: true,
      webhookUrl,
      webhook: info.ok ? info.result : null,
      message: `Webhook berhasil dipasang ke ${webhookUrl}.`,
    });
  }

  if (data.action === "send_test") {
    if (!isTelegramConfigured()) {
      return NextResponse.json(
        { ok: false, message: "TELEGRAM_BOT_TOKEN belum diisi di environment server." },
        { status: 400 },
      );
    }

    const savedRouting = await getTelegramRouting();
    const savedEntry = savedRouting[data.service];
    const targetChatId = savedEntry.chatId.trim();
    const targetThreadId = savedEntry.threadId;

    if (
      (data.chatId !== undefined && data.chatId.trim() !== targetChatId) ||
      (data.threadId !== undefined && data.threadId !== targetThreadId)
    ) {
      return NextResponse.json(
        {
          ok: false,
          message:
            "Pesan uji hanya dapat dikirim ke Chat ID & Thread ID yang sudah tersimpan. Simpan pengaturan routing terlebih dahulu.",
        },
        { status: 400 },
      );
    }

    if (!targetChatId || !/^-?\d{5,20}$/.test(targetChatId)) {
      return NextResponse.json(
        {
          ok: false,
          message: "Simpan Chat ID grup yang valid terlebih dahulu sebelum mengirim pesan uji.",
        },
        { status: 400 },
      );
    }

    const html = [
      `<b>Uji Koneksi Portal E-BIO PENS</b>`,
      "",
      `Topik layanan <b>${escapeTelegramHtml(SERVICE_NAMES[data.service])}</b> sudah terhubung dengan bot.`,
      `Dikirim dari Admin Panel oleh: <b>${escapeTelegramHtml(adminName)}</b>.`,
    ].join("\n");

    const sent = await sendTelegramMessage({
      chatId: targetChatId,
      threadId: targetThreadId,
      html,
    });

    if (!sent.ok) {
      return NextResponse.json(
        { ok: false, message: `Pesan uji gagal dikirim: ${sent.error}` },
        { status: 502 },
      );
    }

    return NextResponse.json({
      ok: true,
      message: `Pesan uji berhasil masuk ke topik ${SERVICE_NAMES[data.service]}.`,
    });
  }

  // action === "retry_queue"
  if (!isTelegramConfigured()) {
    return NextResponse.json(
      { ok: false, message: "TELEGRAM_BOT_TOKEN belum diisi di environment server." },
      { status: 400 },
    );
  }

  if (data.notificationId) {
    const resetOk = await resetNotificationForManualRetry(data.notificationId);
    if (!resetOk) {
      const currentStatus = await getTelegramNotificationStatus(data.notificationId);
      if (currentStatus === "sent") {
        return NextResponse.json(
          {
            ok: false,
            message: "Notifikasi ini sudah terkirim sehingga tidak dapat dikirim ulang.",
          },
          { status: 409 },
        );
      }
      if (currentStatus === "processing") {
        return NextResponse.json(
          { ok: false, message: "Notifikasi sedang dalam proses pengiriman." },
          { status: 409 },
        );
      }
      return NextResponse.json(
        { ok: false, message: "Baris notifikasi tidak ditemukan." },
        { status: 404 },
      );
    }
  }

  const summary = await processTelegramRetryQueue({
    onlyId: data.notificationId,
    limit: 25,
  });
  const notifications = await listRecentTelegramNotifications(25);

  return NextResponse.json({
    ok: true,
    summary,
    notifications,
    message:
      summary.processed === 0
        ? "Tidak ada antrean notifikasi yang menunggu kirim."
        : `Diproses ${summary.processed} notifikasi (${summary.sent} terkirim, ${summary.failed} gagal).`,
  });
}
