"use client";

import {
  AlertCircle,
  Bot,
  CheckCircle2,
  LoaderCircle,
  RefreshCw,
  Save,
  Send,
  Webhook,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { fetchJsonWithFeedback } from "@/lib/client-fetch";
import { useScrollToFeedback } from "@/lib/use-feedback-scroll";
import { cn } from "@/lib/utils";
import type { TelegramNotificationLogItem } from "@/modules/telegram/queue";
import type {
  TelegramBotProfile,
  TelegramRoutingMap,
  TelegramWebhookInfo,
} from "@/modules/telegram/types";
import type { ServiceType } from "@/types";

interface TelegramManagerProps {
  initialRouting: TelegramRoutingMap;
  initialNotifications: TelegramNotificationLogItem[];
  botConfigured: boolean;
  webhookSecretConfigured: boolean;
  portalOrigin: string;
  isSuperAdmin?: boolean;
}

const SERVICE_CARDS: ReadonlyArray<{
  key: ServiceType;
  prefix: string;
  title: string;
  unit: string;
}> = [
  { key: "surat", prefix: "SRT", title: "Permintaan Surat", unit: "Sekretaris E-BIO" },
  { key: "desain", prefix: "DSN", title: "Request Desain", unit: "Departemen MEDFO" },
  { key: "konsul", prefix: "KSL", title: "Konsul Desain", unit: "Departemen MEDFO" },
  { key: "inventaris", prefix: "INV", title: "Inventaris E-BIO", unit: "PJ Inventaris" },
];

const NOTIF_STATUS_STYLES: Record<string, { label: string; className: string }> = {
  sent: {
    label: "Terkirim",
    className:
      "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
  },
  pending: {
    label: "Menunggu",
    className:
      "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
  },
  processing: {
    label: "Mengirim",
    className:
      "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info-fg)]",
  },
  failed: {
    label: "Gagal",
    className:
      "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]",
  },
};

function formatShortWib(iso: string): string {
  try {
    return (
      new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
        .format(new Date(iso))
        .replace(".", ":") + " WIB"
    );
  } catch {
    return iso;
  }
}

export function TelegramManager({
  initialRouting,
  initialNotifications,
  botConfigured,
  webhookSecretConfigured,
  portalOrigin,
  isSuperAdmin = false,
}: TelegramManagerProps) {
  const [routing, setRouting] = useState<TelegramRoutingMap>(initialRouting);
  const [notifications, setNotifications] =
    useState<TelegramNotificationLogItem[]>(initialNotifications);
  const [botProfile, setBotProfile] = useState<TelegramBotProfile | null>(null);
  const [webhookInfo, setWebhookInfo] = useState<TelegramWebhookInfo | null>(null);

  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [feedbackSeq, setFeedbackSeq] = useState(0);
  const feedbackRef = useScrollToFeedback<HTMLDivElement>(feedbackSeq, { block: "center" });

  function showFeedback(next: { kind: "ok" | "error"; text: string }) {
    setFeedback(next);
    setFeedbackSeq((n) => n + 1);
  }

  function updateServiceField(
    service: ServiceType,
    patch: Partial<{ chatId: string; threadId: number | null; enabled: boolean }>,
  ) {
    setRouting((prev) => ({
      ...prev,
      [service]: { ...prev[service], ...patch },
    }));
  }

  async function handleSaveRouting() {
    if (busyAction) return;
    setBusyAction("save");
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        routing?: TelegramRoutingMap;
      }>(
        "/api/admin/telegram/routing",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(routing),
        },
        {
          fallbackErrorMessage: "Gagal menyimpan routing Telegram.",
          networkErrorMessage: "Gagal menghubungi server saat menyimpan pengaturan.",
        },
      );
      if (!res.ok) {
        showFeedback({ kind: "error", text: res.message });
        return;
      }
      if (res.data.routing) setRouting(res.data.routing);
      showFeedback({
        kind: "ok",
        text: res.data.message ?? "Pengaturan routing Telegram tersimpan.",
      });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleCheckStatus() {
    if (busyAction) return;
    setBusyAction("check");
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        bot?: TelegramBotProfile;
        webhook?: TelegramWebhookInfo | null;
      }>(
        "/api/admin/telegram/action",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "check_status" }),
        },
        {
          fallbackErrorMessage: "Gagal memeriksa bot Telegram.",
          networkErrorMessage: "Koneksi gagal saat memeriksa bot.",
        },
      );
      if (!res.ok) {
        showFeedback({ kind: "error", text: res.message });
        return;
      }
      if (res.data.bot) setBotProfile(res.data.bot);
      setWebhookInfo(res.data.webhook ?? null);
      showFeedback({ kind: "ok", text: res.data.message ?? "Bot Telegram aktif." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRegisterWebhook() {
    if (busyAction) return;
    setBusyAction("webhook");
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        webhook?: TelegramWebhookInfo | null;
      }>(
        "/api/admin/telegram/action",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "register_webhook" }),
        },
        {
          fallbackErrorMessage: "Gagal memasang webhook.",
          networkErrorMessage: "Koneksi gagal saat memasang webhook.",
        },
      );
      if (!res.ok) {
        showFeedback({ kind: "error", text: res.message });
        return;
      }
      if (res.data.webhook) setWebhookInfo(res.data.webhook);
      showFeedback({ kind: "ok", text: res.data.message ?? "Webhook terpasang." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleSendTest(service: ServiceType) {
    if (busyAction) return;
    setBusyAction(`test:${service}`);
    setFeedback(null);
    try {
      const entry = routing[service];
      const res = await fetchJsonWithFeedback<{ ok?: boolean; message?: string }>(
        "/api/admin/telegram/action",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "send_test",
            service,
            chatId: entry.chatId,
            threadId: entry.threadId,
          }),
        },
        {
          fallbackErrorMessage: "Pesan uji gagal dikirim.",
          networkErrorMessage: "Koneksi gagal saat mengirim pesan uji.",
        },
      );
      if (!res.ok) {
        showFeedback({ kind: "error", text: res.message });
        return;
      }
      showFeedback({ kind: "ok", text: res.data.message ?? "Pesan uji terkirim." });
    } finally {
      setBusyAction(null);
    }
  }

  async function handleRetryQueue(notificationId?: number) {
    if (busyAction) return;
    setBusyAction(notificationId ? `retry:${notificationId}` : "retry:all");
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        notifications?: TelegramNotificationLogItem[];
      }>(
        "/api/admin/telegram/action",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "retry_queue",
            ...(notificationId ? { notificationId } : {}),
          }),
        },
        {
          fallbackErrorMessage: "Gagal memproses antrean.",
          networkErrorMessage: "Koneksi gagal saat memproses antrean.",
        },
      );
      if (!res.ok) {
        showFeedback({ kind: "error", text: res.message });
        return;
      }
      if (res.data.notifications) setNotifications(res.data.notifications);
      showFeedback({ kind: "ok", text: res.data.message ?? "Antrean selesai diproses." });
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="space-y-6">
      {!isSuperAdmin ? (
        <div className="border-gold-400 bg-gold-50 text-foreground flex items-start gap-2.5 rounded-xl border p-4 text-xs leading-relaxed">
          <AlertCircle className="text-gold-800 mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Kamu masuk dengan peran <strong>Operator / CP</strong>. Kamu dapat melihat status dan
            log notifikasi Telegram, namun hanya akun berstatus <strong>Admin</strong> yang dapat
            mengubah routing, memasang webhook, atau menjalankan aksi bot.
          </p>
        </div>
      ) : null}

      {feedback ? (
        <div
          ref={feedbackRef}
          tabIndex={-1}
          role={feedback.kind === "error" ? "alert" : "status"}
          aria-live={feedback.kind === "error" ? "assertive" : "polite"}
          className={cn(
            "flex scroll-mt-36 scroll-mb-12 items-start gap-2.5 rounded-xl border p-3.5 text-sm font-medium outline-none focus-visible:outline-2 focus-visible:outline-offset-2",
            feedback.kind === "error"
              ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)] focus-visible:outline-[var(--status-danger-fg)]"
              : "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)] focus-visible:outline-[var(--status-success-fg)]",
          )}
        >
          {feedback.kind === "error" ? (
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          )}
          <span className="break-words">{feedback.text}</span>
        </div>
      ) : null}

      {/* Card 1: Bot Status & 1-Click Webhook */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-lg">
                <Bot className="text-navy-700 size-5" aria-hidden="true" />
                <span>Koneksi Bot &amp; Webhook</span>
              </CardTitle>
              <CardDescription>
                Telegram bersifat opsional per layanan. Jika dimatikan, pengajuan tetap aman lewat
                WhatsApp &amp; Admin Panel.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="border-border bg-surface-subtle/60 rounded-xl border p-3.5">
              <p className="text-foreground-muted text-xs font-medium">TELEGRAM_BOT_TOKEN</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
                {botConfigured ? (
                  <>
                    <CheckCircle2
                      className="size-4 text-[var(--status-success-fg)]"
                      aria-hidden="true"
                    />
                    <span className="text-navy-900">
                      Terpasang{botProfile?.username ? ` (@${botProfile.username})` : ""}
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle
                      className="size-4 text-[var(--status-warning-fg)]"
                      aria-hidden="true"
                    />
                    <span className="text-foreground-muted">Belum diisi di env</span>
                  </>
                )}
              </p>
            </div>

            <div className="border-border bg-surface-subtle/60 rounded-xl border p-3.5">
              <p className="text-foreground-muted text-xs font-medium">TELEGRAM_WEBHOOK_SECRET</p>
              <p className="mt-1 flex items-center gap-1.5 text-sm font-semibold">
                {webhookSecretConfigured ? (
                  <>
                    <CheckCircle2
                      className="size-4 text-[var(--status-success-fg)]"
                      aria-hidden="true"
                    />
                    <span className="text-navy-900">Terpasang (siap verifikasi)</span>
                  </>
                ) : (
                  <>
                    <AlertCircle
                      className="size-4 text-[var(--status-warning-fg)]"
                      aria-hidden="true"
                    />
                    <span className="text-foreground-muted">Belum diisi di env</span>
                  </>
                )}
              </p>
            </div>
          </div>

          {webhookInfo ? (
            <div className="border-navy-200 bg-navy-50/60 space-y-1 rounded-xl border p-3.5 text-xs">
              <p className="text-navy-900 font-semibold">Status Webhook Aktif:</p>
              <p className="text-foreground font-mono break-all">
                {webhookInfo.url || "(belum terpasang)"}
              </p>
              {webhookInfo.last_error_message ? (
                <p className="text-destructive">Error terakhir: {webhookInfo.last_error_message}</p>
              ) : null}
            </div>
          ) : null}

          {isSuperAdmin ? (
            <div className="flex flex-wrap gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={handleCheckStatus}
                disabled={!botConfigured || busyAction !== null}
              >
                {busyAction === "check" ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Bot className="size-4" aria-hidden="true" />
                )}
                <span>Cek Koneksi Bot</span>
              </Button>

              <Button
                type="button"
                variant="gold"
                onClick={handleRegisterWebhook}
                disabled={!botConfigured || !webhookSecretConfigured || busyAction !== null}
              >
                {busyAction === "webhook" ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Webhook className="size-4" aria-hidden="true" />
                )}
                <span>Pasang Webhook Otomatis</span>
              </Button>
            </div>
          ) : null}

          <p className="text-foreground-muted text-xs leading-relaxed">
            Target URL webhook saat ini:{" "}
            <code className="text-foreground font-mono break-all">
              {portalOrigin}/api/telegram/webhook
            </code>
            . Setelah webhook aktif di URL HTTPS produksi (Vercel), minta{" "}
            <strong>admin grup Telegram</strong> mengetik{" "}
            <code className="text-foreground font-mono">/id</code> di dalam tiap topik
            grup/supergroup (berfungsi walau grup belum tersimpan) untuk mendapatkan Chat ID dan
            Thread ID. Untuk mengaktifkan perintah{" "}
            <code className="text-foreground font-mono">/status</code> lewat DM, kirim{" "}
            <code className="text-foreground font-mono">/id</code> ke bot lewat DM lalu simpan ID
            Telegram pengurus di <strong>Pengaturan → Whitelist Admin</strong>.
          </p>
        </CardContent>
      </Card>

      {/* Card 2: Routing per Layanan */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Routing Grup &amp; Topik per Layanan</CardTitle>
          <CardDescription>
            Semua layanan bisa diarahkan ke satu grup CP dengan Topics aktif (Chat ID sama, Thread
            ID berbeda) atau grup terpisah.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-4 md:grid-cols-2">
            {SERVICE_CARDS.map((svc) => {
              const entry = routing[svc.key];
              return (
                <div
                  key={svc.key}
                  className="border-border bg-surface-subtle/40 space-y-3.5 rounded-xl border p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-foreground-muted text-xs font-medium">{svc.unit}</p>
                      <h3 className="font-heading text-navy-900 text-base font-bold">
                        {svc.title}
                      </h3>
                    </div>
                    <span className="border-navy-200 bg-navy-50 text-navy-900 rounded-md border px-2 py-0.5 font-mono text-xs font-bold">
                      {svc.prefix}
                    </span>
                  </div>

                  <label className="border-border bg-surface flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2 text-xs font-semibold">
                    <input
                      type="checkbox"
                      checked={entry.enabled}
                      disabled={!isSuperAdmin}
                      onChange={(e) => updateServiceField(svc.key, { enabled: e.target.checked })}
                      className="accent-navy-700 size-4 shrink-0"
                    />
                    <span>Aktifkan notifikasi Telegram untuk {svc.title}</span>
                  </label>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1">
                      <label
                        htmlFor={`chat-${svc.key}`}
                        className="text-foreground block text-xs font-semibold"
                      >
                        Chat ID Grup
                      </label>
                      <Input
                        id={`chat-${svc.key}`}
                        type="text"
                        inputMode="numeric"
                        placeholder="-1001234567890"
                        value={entry.chatId}
                        disabled={!isSuperAdmin}
                        onChange={(e) => updateServiceField(svc.key, { chatId: e.target.value })}
                        className="font-mono text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label
                        htmlFor={`thread-${svc.key}`}
                        className="text-foreground block text-xs font-semibold"
                      >
                        Thread ID Topik (Opsional)
                      </label>
                      <Input
                        id={`thread-${svc.key}`}
                        type="text"
                        inputMode="numeric"
                        placeholder="Kosong = Umum"
                        value={entry.threadId ?? ""}
                        disabled={!isSuperAdmin}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, "");
                          updateServiceField(svc.key, {
                            threadId: raw ? Number(raw) : null,
                          });
                        }}
                        className="font-mono text-xs"
                      />
                    </div>
                  </div>

                  {isSuperAdmin ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleSendTest(svc.key)}
                      disabled={!botConfigured || !entry.chatId.trim() || busyAction !== null}
                      className="w-full"
                    >
                      {busyAction === `test:${svc.key}` ? (
                        <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Send className="size-3.5" aria-hidden="true" />
                      )}
                      <span>Kirim Pesan Uji ke Topik Ini</span>
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </div>

          {isSuperAdmin ? (
            <div className="border-border flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <p className="text-foreground-muted text-xs">
                Perubahan langsung berlaku untuk semua pengajuan berikutnya tanpa restart.
              </p>
              <Button
                type="button"
                variant="default"
                size="lg"
                onClick={handleSaveRouting}
                disabled={busyAction !== null}
                className="w-full sm:w-auto"
              >
                {busyAction === "save" ? (
                  <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="size-4" aria-hidden="true" />
                )}
                <span>Simpan Pengaturan Routing</span>
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Card 3: Queue & Delivery Logs */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="text-lg">Log &amp; Antrean Pengiriman</CardTitle>
              <CardDescription>
                Jika Telegram sedang bermasalah saat peminta mengirim form, pesan tetap aman di
                antrean untuk dicoba ulang.
              </CardDescription>
            </div>
            {isSuperAdmin ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleRetryQueue()}
                disabled={!botConfigured || busyAction !== null}
              >
                {busyAction === "retry:all" ? (
                  <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                )}
                <span>Proses Antrean Sekarang</span>
              </Button>
            ) : null}
          </div>
        </CardHeader>
        <CardContent>
          {notifications.length === 0 ? (
            <div className="border-border bg-surface-subtle/50 text-foreground-muted rounded-xl border p-6 text-center text-sm">
              Belum ada riwayat notifikasi Telegram. Aktifkan minimal satu layanan di atas lalu
              ajukan tiket untuk melihat log pengiriman di sini.
            </div>
          ) : (
            <div className="space-y-2.5">
              {notifications.map((item) => {
                const badge = NOTIF_STATUS_STYLES[item.status] ?? {
                  label: item.status,
                  className: "border-border bg-surface-subtle text-foreground",
                };
                return (
                  <div
                    key={item.id}
                    className="border-border bg-surface flex flex-col gap-2.5 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border-navy-200 bg-navy-50 text-navy-900 rounded border px-2 py-0.5 font-mono text-xs font-bold">
                          {item.ticketCode ?? `#${item.id}`}
                        </span>
                        <span
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[11px] font-semibold",
                            badge.className,
                          )}
                        >
                          {badge.label}
                        </span>
                        <span className="text-foreground-muted font-mono text-[11px]">
                          Percobaan {item.attempts}/{item.maxAttempts}
                        </span>
                      </div>
                      <p className="text-foreground-muted text-xs">
                        Chat <code className="font-mono">{item.chatId}</code>
                        {item.threadId ? (
                          <>
                            {" "}
                            · Topik <code className="font-mono">{item.threadId}</code>
                          </>
                        ) : null}{" "}
                        · {formatShortWib(item.createdAt)}
                      </p>
                      {item.lastError ? (
                        <p className="text-destructive text-xs break-words">{item.lastError}</p>
                      ) : null}
                    </div>

                    {isSuperAdmin && (item.status === "failed" || item.status === "pending") ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleRetryQueue(item.id)}
                        disabled={!botConfigured || busyAction !== null}
                        className="shrink-0"
                      >
                        {busyAction === `retry:${item.id}` ? (
                          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <RefreshCw className="size-3.5" aria-hidden="true" />
                        )}
                        <span>Coba Lagi</span>
                      </Button>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
