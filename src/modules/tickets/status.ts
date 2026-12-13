import type { LoanStatus, TicketStatus } from "@/types";

/**
 * Terminal ticket statuses eligible for retention automation (DEC-021).
 * Tickets reopened to `diproses` retain their historical `completed_at` timestamp,
 * so retention steps MUST filter explicitly by terminal status rather than `completed_at IS NOT NULL`.
 */
export const TERMINAL_TICKET_STATUSES = ["selesai", "ditolak", "dibatalkan"] as const;
const TERMINAL_TICKET_STATUS_SET = new Set<TicketStatus>(TERMINAL_TICKET_STATUSES);

/**
 * Canonical allowed status transition matrix for non-inventory tickets (`SRT`, `DSN`, `KSL`).
 * - No rollback to `baru` from `diproses`, `selesai`, `ditolak`, or `dibatalkan`.
 * - Limited re-open (`selesai` / `ditolak` -> `diproses`) preserves `completed_at`.
 * - `dibatalkan` is strictly terminal.
 */
export const ALLOWED_TICKET_TRANSITIONS: Record<TicketStatus, readonly TicketStatus[]> = {
  baru: ["diproses", "selesai", "ditolak", "dibatalkan"],
  diproses: ["selesai", "ditolak", "dibatalkan"],
  selesai: ["diproses"],
  ditolak: ["diproses"],
  dibatalkan: [],
};

export function isTerminalTicketStatus(status: TicketStatus): boolean {
  return TERMINAL_TICKET_STATUS_SET.has(status);
}

export function getAllowedNextTicketStatuses(current: TicketStatus): readonly TicketStatus[] {
  return ALLOWED_TICKET_TRANSITIONS[current];
}

export function isTicketTransitionAllowed(from: TicketStatus, to: TicketStatus): boolean {
  if (from === to) return true;
  return ALLOWED_TICKET_TRANSITIONS[from].includes(to);
}

/**
 * Single canonical 1-to-1 status mapping table between `loans.status` and `tickets.status` for `INV-*` (DEC-021):
 * | loans.status       | tickets.status |
 * | ------------------ | -------------- |
 * | pending_approval   | baru           |
 * | borrowed           | diproses       |
 * | returned           | selesai        |
 * | cancelled          | dibatalkan     |
 */
export const INVENTORY_STATUS_SYNC_TABLE: ReadonlyArray<{
  readonly loanStatus: LoanStatus;
  readonly ticketStatus: TicketStatus;
}> = [
  { loanStatus: "pending_approval", ticketStatus: "baru" },
  { loanStatus: "borrowed", ticketStatus: "diproses" },
  { loanStatus: "returned", ticketStatus: "selesai" },
  { loanStatus: "cancelled", ticketStatus: "dibatalkan" },
] as const;

export const LOAN_TO_TICKET_STATUS: Record<LoanStatus, TicketStatus> = {
  pending_approval: "baru",
  borrowed: "diproses",
  returned: "selesai",
  cancelled: "dibatalkan",
};

/**
 * Resolves the exact synchronized `tickets.status` for a given `loans.status`.
 * Enforced in a single place across all inventory creation/return/admin lifecycle mutations.
 */
export function getTicketStatusForLoanStatus(loanStatus: LoanStatus): TicketStatus {
  return LOAN_TO_TICKET_STATUS[loanStatus];
}

/**
 * Verifies whether a `(ticketStatus, loanStatus)` pair satisfies the canonical `INV <-> loans` invariant.
 */
export function isSyncedInventoryStatusPair(
  ticketStatus: TicketStatus,
  loanStatus: LoanStatus,
): boolean {
  return LOAN_TO_TICKET_STATUS[loanStatus] === ticketStatus;
}
