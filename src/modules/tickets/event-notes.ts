import type { TicketStatus } from "@/types";

/**
 * Single source of truth for system-generated `ticket_events.note` sentences shared between
 * event writers (`src/modules/admin/service.ts`, `src/modules/inventory/service.ts`) and the
 * 180-day retention anonymizer (`src/modules/admin/retention.ts`).
 *
 * Keeping writers and SQL `LIKE` matchers bound to these shared constants guarantees they never
 * drift out of sync (preventing accidental anonymization of neutral audit milestones or missed
 * anonymization of legacy custom notes).
 */

export const ANONYMIZED_INTERNAL_NOTE = "[Catatan dianonimkan]";
export const ANONYMIZED_INVENTORY_STATUS_NOTE = "[Catatan status inventaris dianonimkan]";

/** Exact neutral sentence written when a requester submits an inventory return (D8 / D9). */
export const REQUESTER_RETURN_EVENT_NOTE = "Barang telah dikembalikan beserta foto bukti.";

/** Prefix & SQL LIKE pattern for non-PII `public_token` rotation audit logs (`internal_note`). */
export const TOKEN_ROTATION_EVENT_NOTE_PREFIX = "Tautan lacak publik diperbarui oleh ";
export const TOKEN_ROTATION_EVENT_NOTE_LIKE = `${TOKEN_ROTATION_EVENT_NOTE_PREFIX}%`;

export function formatTokenRotationEventNote(adminName: string): string {
  return `${TOKEN_ROTATION_EVENT_NOTE_PREFIX}${adminName} (tautan lama dinonaktifkan).`;
}

/** Prefix & SQL LIKE pattern for standard admin ticket status transitions (`status_changed`). */
export const ADMIN_STATUS_CHANGED_EVENT_NOTE_PREFIX = "Status diubah menjadi ";
export const ADMIN_STATUS_CHANGED_EVENT_NOTE_LIKE = `${ADMIN_STATUS_CHANGED_EVENT_NOTE_PREFIX}%`;

export function formatAdminStatusChangedEventNote(
  nextStatus: TicketStatus,
  adminName: string,
): string {
  return `${ADMIN_STATUS_CHANGED_EVENT_NOTE_PREFIX}${nextStatus} oleh ${adminName}.`;
}

/** Prefix & SQL LIKE pattern for inventory loan approval (`status_changed`). */
export const LOAN_APPROVED_EVENT_NOTE_PREFIX = "Peminjaman disetujui oleh ";
export const LOAN_APPROVED_EVENT_NOTE_LIKE = `${LOAN_APPROVED_EVENT_NOTE_PREFIX}%`;

export function formatLoanApprovedEventNote(adminName: string): string {
  return `${LOAN_APPROVED_EVENT_NOTE_PREFIX}${adminName}.`;
}

/** Prefix & SQL LIKE pattern for inventory loan return confirmation (`status_changed`). */
export const LOAN_RETURN_CONFIRMED_EVENT_NOTE_PREFIX = "Pengembalian dikonfirmasi oleh ";
export const LOAN_RETURN_CONFIRMED_EVENT_NOTE_LIKE = `${LOAN_RETURN_CONFIRMED_EVENT_NOTE_PREFIX}%`;

export function formatLoanReturnConfirmedEventNote(adminName: string): string {
  return `${LOAN_RETURN_CONFIRMED_EVENT_NOTE_PREFIX}${adminName}.`;
}

/** Prefix & SQL LIKE pattern for inventory loan cancellation (`status_changed`). */
export const LOAN_CANCELLED_EVENT_NOTE_PREFIX = "Peminjaman dibatalkan oleh ";
export const LOAN_CANCELLED_EVENT_NOTE_LIKE = `${LOAN_CANCELLED_EVENT_NOTE_PREFIX}%`;

export function formatLoanCancelledEventNote(adminName: string): string {
  return `${LOAN_CANCELLED_EVENT_NOTE_PREFIX}${adminName} (stok dikembalikan).`;
}

/**
 * Standard non-PII `status_changed` LIKE patterns written by admins on `inventaris` tickets
 * that 180-day retention must preserve verbatim (anything else is treated as legacy free text).
 */
export const INVENTORY_ADMIN_STANDARD_STATUS_NOTE_LIKES = [
  ADMIN_STATUS_CHANGED_EVENT_NOTE_LIKE,
  LOAN_APPROVED_EVENT_NOTE_LIKE,
  LOAN_RETURN_CONFIRMED_EVENT_NOTE_LIKE,
  LOAN_CANCELLED_EVENT_NOTE_LIKE,
] as const;
