import { truncateSurrogateSafe } from "@/lib/text-sanitize";
import {
  escapeTelegramHtml,
  TELEGRAM_SAFE_HTML_LIMIT,
  truncateTelegramHtmlSafely,
} from "@/modules/telegram/formatter";
import {
  formatHumanDateId,
  formatPhoneForDisplay,
  sanitizeWhatsAppSingleLine,
} from "@/modules/tickets/message-template";
import type { LoanStatus } from "@/types";
import type { EffectiveLoanStatus, LoanItemSummary } from "./types";

/**
 * Checks whether two inclusive YYYY-MM-DD date ranges `[aStart, aEnd]` and `[bStart, bEnd]` overlap.
 */
export function dateRangesOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string,
): boolean {
  return aStart <= bEnd && aEnd >= bStart;
}

/**
 * Counts inclusive calendar days between `startIso` and `endIso` (minimum 1 when equal).
 */
export function countInclusiveDays(startIso: string, endIso: string): number {
  const startMs = Date.parse(`${startIso}T00:00:00Z`);
  const endMs = Date.parse(`${endIso}T00:00:00Z`);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return 0;
  return Math.floor((endMs - startMs) / 86_400_000) + 1;
}

/**
 * Dynamically computes `overdue` ("Terlambat") when a `borrowed` loan passes `dueDate` in WIB.
 */
export function computeEffectiveLoanStatus(
  status: LoanStatus,
  dueDate: string,
  todayWib: string,
): EffectiveLoanStatus {
  if (status === "borrowed" && dueDate < todayWib) {
    return "overdue";
  }
  return status;
}

export function computeAvailableStock(stockTotal: number, reservedQty: number): number {
  return Math.max(0, stockTotal - Math.max(0, reservedQty));
}

/**
 * Formats a clean, 4-byte-emoji-free WhatsApp message for an inventory loan (`INV-*`).
 */
export function formatInventoryWhatsAppMessage(params: {
  code: string;
  department: string;
  purpose: string;
  borrowDate: string;
  dueDate: string;
  borrowerName: string;
  borrowerContact: string;
  items: LoanItemSummary[];
  note?: string;
  requireApproval: boolean;
  trackingUrl: string;
  intro?: string;
}): { fullMessage: string; compactMessage: string } {
  const introLine =
    params.intro?.trim() || "Halo PJ Inventaris E-BIO, berikut pengajuan peminjaman barang:";
  const statusLabel = params.requireApproval ? "Menunggu Persetujuan" : "Dipinjam";

  const safeDept = sanitizeWhatsAppSingleLine(params.department);
  const safePurpose = sanitizeWhatsAppSingleLine(params.purpose);
  const safeBorrowerName = sanitizeWhatsAppSingleLine(params.borrowerName);
  const compactPurpose = truncateSurrogateSafe(safePurpose, 140);
  const itemLines = params.items.map(
    (item) => `• ${sanitizeWhatsAppSingleLine(item.itemName)} (${item.qty}x)`,
  );

  const lines: string[] = [
    introLine,
    "",
    `*[${params.code}] PEMINJAMAN INVENTARIS*`,
    "",
    "*Detail Peminjaman*",
    `• *Status:* ${statusLabel}`,
    `• *Departemen:* ${safeDept}`,
    `• *Keperluan:* ${safePurpose}`,
    `• *Tanggal Pinjam:* ${formatHumanDateId(params.borrowDate)}`,
    `• *Tanggal Kembali:* ${formatHumanDateId(params.dueDate)}`,
    "",
    "*Daftar Barang*",
    ...itemLines,
    "",
    "*Penanggung Jawab*",
    `• *PJ:* ${safeBorrowerName}`,
    `• *WA PJ:* ${formatPhoneForDisplay(params.borrowerContact)}`,
    ...(params.note?.trim() ? ["", "*Catatan*", `• ${params.note.trim()}`] : []),
    "",
    `*Lacak status:* ${params.trackingUrl}`,
  ];

  const compactLines: string[] = [
    introLine,
    "",
    `*[${params.code}] PEMINJAMAN INVENTARIS*`,
    `• *Departemen:* ${safeDept}`,
    `• *Keperluan:* ${compactPurpose}`,
    `• *Jadwal:* ${formatHumanDateId(params.borrowDate)} s/d ${formatHumanDateId(params.dueDate)}`,
    `• *Jumlah jenis barang:* ${params.items.length} item`,
    "",
    `*Detail & status:* ${params.trackingUrl}`,
    "_(Pesan diringkas karena batas panjang URL WhatsApp — rincian lengkap tersimpan di tiket.)_",
  ];

  return {
    fullMessage: lines.join("\n").trim(),
    compactMessage: compactLines.join("\n").trim(),
  };
}

export const OVERDUE_REMINDER_BATCH_SIZE = 8;

export interface OverdueReminderLoanInput {
  code: string;
  department: string | null;
  purpose: string;
  borrowerName: string | null;
  borrowerContact: string | null;
  dueDate: string;
  items: LoanItemSummary[];
  trackingUrl: string;
}

/**
 * Splits overdue inventory reminders into Telegram-safe HTML batches (default 8 loans/message,
 * each strictly `<= 3,900` chars with balanced tags & entities — F-17).
 */
export function formatOverdueReminderTelegramBatches(params: {
  todayWib: string;
  loans: OverdueReminderLoanInput[];
  batchSize?: number;
}): string[] {
  const batchSize = Math.min(Math.max(params.batchSize ?? OVERDUE_REMINDER_BATCH_SIZE, 1), 10);
  if (params.loans.length === 0) return [];

  const totalBatches = Math.ceil(params.loans.length / batchSize);
  const batches: string[] = [];

  for (let b = 0; b < totalBatches; b++) {
    const slice = params.loans.slice(b * batchSize, (b + 1) * batchSize);
    const partSuffix = totalBatches > 1 ? ` — Bagian ${b + 1}/${totalBatches}` : "";
    const lines: string[] = [
      `<b>⚠️ PENGINGAT INVENTARIS TERLAMBAT (${escapeTelegramHtml(formatHumanDateId(params.todayWib))}${escapeTelegramHtml(partSuffix)})</b>`,
      `Terdapat <b>${params.loans.length}</b> peminjaman yang melewati tanggal kembali:`,
      "",
    ];

    for (const loan of slice) {
      const itemsText = loan.items.map((i) => `${i.itemName} (${i.qty}x)`).join(", ");
      lines.push(
        `• <b>[${escapeTelegramHtml(loan.code)}]</b> ${escapeTelegramHtml(loan.purpose)}${
          loan.department ? ` (${escapeTelegramHtml(loan.department)})` : ""
        }`,
      );
      lines.push(`  Jatuh tempo: <b>${escapeTelegramHtml(formatHumanDateId(loan.dueDate))}</b>`);
      lines.push(`  Barang: ${escapeTelegramHtml(itemsText)}`);
      if (loan.borrowerName) {
        const contactPart = loan.borrowerContact
          ? ` — <a href="https://wa.me/${escapeTelegramHtml(
              loan.borrowerContact.replace(/\D/g, ""),
            )}">${escapeTelegramHtml(formatPhoneForDisplay(loan.borrowerContact))}</a>`
          : "";
        lines.push(`  PJ: ${escapeTelegramHtml(loan.borrowerName)}${contactPart}`);
      }
      lines.push(`  Lacak: ${escapeTelegramHtml(loan.trackingUrl)}`);
      lines.push("");
    }

    batches.push(truncateTelegramHtmlSafely(lines.join("\n").trim(), TELEGRAM_SAFE_HTML_LIMIT));
  }

  return batches;
}

/**
 * Formats an HTML overdue reminder message for Telegram CP group (`inventaris` topic).
 */
export function formatOverdueReminderTelegramHtml(params: {
  todayWib: string;
  loans: OverdueReminderLoanInput[];
}): string {
  return (
    formatOverdueReminderTelegramBatches({
      ...params,
      batchSize: Math.max(params.loans.length, 1),
    })[0] ?? ""
  );
}
