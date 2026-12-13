import { after } from "next/server";
import {
  checkRateLimit,
  type GlobalHourlyQuotaKind,
  type GlobalHourlyQuotaResult,
} from "@/lib/rate-limit";
import { isTelegramConfigured, sendTelegramMessage } from "@/modules/telegram/client";
import { getTelegramRouting } from "@/modules/telegram/queue";
import type { TelegramRoutingMap } from "@/modules/telegram/types";

const QUOTA_LABELS: Record<GlobalHourlyQuotaKind, string> = {
  tickets: "Pengajuan Tiket SOP & Inventaris",
  uploads: "Unggahan Foto Bukti Pengembalian",
  shortener: "Pembuatan Tautan Pendek (Shortener)",
};

/**
 * Deterministic service priority for 70% global quota alerts (F-44 / DEC-027):
 * Surat group first; if disabled or unconfigured, falls back to the active
 * group with the lowest canonical service order.
 */
export const QUOTA_ALERT_SERVICE_ORDER = ["surat", "desain", "konsul", "inventaris"] as const;

export function selectQuotaAlertTarget(
  routing: TelegramRoutingMap,
): { chatId: string; threadId: number | null } | null {
  for (const key of QUOTA_ALERT_SERVICE_ORDER) {
    const ch = routing[key];
    if (ch?.enabled && ch.chatId.trim()) {
      return { chatId: ch.chatId.trim(), threadId: ch.threadId };
    }
  }
  return null;
}

async function resolveAdminTelegramAlertTarget(): Promise<{
  chatId: string;
  threadId: number | null;
} | null> {
  if (!isTelegramConfigured()) return null;
  const routing = await getTelegramRouting();
  return selectQuotaAlertTarget(routing);
}

/**
 * Schedules a non-blocking, deduplicated (max 1 per hour per quota bucket) Telegram warning
 * to admins whenever a portal-wide hourly quota reaches >= 70% usage (F-16).
 */
export function scheduleGlobalQuotaAlertIfNeeded(
  kind: GlobalHourlyQuotaKind,
  quota: GlobalHourlyQuotaResult,
): void {
  if (!quota.warningThresholdReached) return;

  after(async () => {
    try {
      const target = await resolveAdminTelegramAlertTarget();
      if (!target) return;

      // Deduplicate: at most 1 warning per quota kind per rolling hour
      const dedupe = await checkRateLimit({
        namespace: "global:quota:alert",
        identifier: kind,
        limit: 1,
        windowSeconds: 3600,
      });
      if (!dedupe.allowed) return;

      const label = QUOTA_LABELS[kind];
      const resetMinutes = Math.max(1, Math.ceil(quota.retryAfterSeconds / 60));
      const html = [
        "<b>⚠️ Peringatan Kuota Global Portal E-BIO (≥ 70%)</b>",
        "",
        `• <b>Layanan:</b> ${label}`,
        `• <b>Pemakaian jam ini:</b> ${quota.count}/${quota.limit} (${quota.usagePercent}%)`,
        `• <b>Reset jendela:</b> ±${resetMinutes} menit lagi`,
        "",
        "Pantau potensi lonjakan trafik atau spam di Admin Panel. Jika kuota mencapai 100%, pengajuan sementara ditahan dengan pesan ramah hingga jendela berikutnya dan panitia dapat berkoordinasi lewat WhatsApp CP.",
      ].join("\n");

      await sendTelegramMessage({
        chatId: target.chatId,
        threadId: target.threadId,
        html,
      });
    } catch {
      // Never fail or leak secrets from a background alert attempt
      console.error(`[quota-alert] Failed to dispatch 70% quota alert for ${kind}`);
    }
  });
}
