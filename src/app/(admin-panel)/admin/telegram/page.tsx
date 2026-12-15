import type { Metadata } from "next";
import { TelegramManager } from "@/components/admin/telegram-manager";
import { requireAdminPage } from "@/lib/auth/admin";
import { getTelegramWebhookSecret, isTelegramConfigured } from "@/modules/telegram/client";
import {
  getConfiguredPortalOrigin,
  getTelegramRouting,
  listRecentTelegramNotifications,
} from "@/modules/telegram/queue";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Bot & Notifikasi Telegram · Admin",
  description: "Kelola routing topik grup CP Telegram, webhook bot, dan antrean notifikasi tiket.",
};

export default async function AdminTelegramPage() {
  const { admin } = await requireAdminPage({ superAdminOnly: true });

  const [routing, notifications] = await Promise.all([
    getTelegramRouting(),
    listRecentTelegramNotifications(25),
  ]);

  return (
    <div className="space-y-6">
      <h1 className="font-heading text-navy-900 text-2xl font-extrabold tracking-tight sm:text-3xl">
        Notifikasi &amp; Bot Telegram
      </h1>

      <TelegramManager
        initialRouting={routing}
        initialNotifications={notifications}
        botConfigured={isTelegramConfigured()}
        webhookSecretConfigured={Boolean(getTelegramWebhookSecret())}
        portalOrigin={getConfiguredPortalOrigin()}
        isSuperAdmin={admin.role === "admin"}
      />
    </div>
  );
}
