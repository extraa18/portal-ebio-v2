import { describe, expect, it } from "vitest";
import type { LoanStatus, TicketStatus } from "@/types";
import {
  ALLOWED_TICKET_TRANSITIONS,
  getTicketStatusForLoanStatus,
  INVENTORY_STATUS_SYNC_TABLE,
  isSyncedInventoryStatusPair,
  isTerminalTicketStatus,
  isTicketTransitionAllowed,
  LOAN_TO_TICKET_STATUS,
  TERMINAL_TICKET_STATUSES,
} from "./status";

const ALL_TICKET_STATUSES: TicketStatus[] = [
  "baru",
  "diproses",
  "selesai",
  "ditolak",
  "dibatalkan",
];
const ALL_LOAN_STATUSES: LoanStatus[] = ["pending_approval", "borrowed", "returned", "cancelled"];

describe("DEC-021 / F-09 — Canonical INV <-> loans Status Sync Invariants", () => {
  it("maps every LoanStatus 1-to-1 to its exact TicketStatus in INVENTORY_STATUS_SYNC_TABLE", () => {
    expect(INVENTORY_STATUS_SYNC_TABLE).toEqual([
      { loanStatus: "pending_approval", ticketStatus: "baru" },
      { loanStatus: "borrowed", ticketStatus: "diproses" },
      { loanStatus: "returned", ticketStatus: "selesai" },
      { loanStatus: "cancelled", ticketStatus: "dibatalkan" },
    ]);

    for (const row of INVENTORY_STATUS_SYNC_TABLE) {
      expect(getTicketStatusForLoanStatus(row.loanStatus)).toBe(row.ticketStatus);
      expect(LOAN_TO_TICKET_STATUS[row.loanStatus]).toBe(row.ticketStatus);
      expect(isSyncedInventoryStatusPair(row.ticketStatus, row.loanStatus)).toBe(true);
    }
  });

  it("checks the full Cartesian product (5 ticket statuses x 4 loan statuses): strictly 4 synced pairs and 16 desynced pairs", () => {
    const syncedPairs: Array<[TicketStatus, LoanStatus]> = [];
    const desyncedPairs: Array<[TicketStatus, LoanStatus]> = [];

    for (const ticketStatus of ALL_TICKET_STATUSES) {
      for (const loanStatus of ALL_LOAN_STATUSES) {
        if (isSyncedInventoryStatusPair(ticketStatus, loanStatus)) {
          syncedPairs.push([ticketStatus, loanStatus]);
        } else {
          desyncedPairs.push([ticketStatus, loanStatus]);
        }
      }
    }

    expect(syncedPairs).toEqual([
      ["baru", "pending_approval"],
      ["diproses", "borrowed"],
      ["selesai", "returned"],
      ["dibatalkan", "cancelled"],
    ]);
    expect(desyncedPairs).toHaveLength(16);

    // `ditolak` is never a valid synchronized status for any loan
    for (const loanStatus of ALL_LOAN_STATUSES) {
      expect(isSyncedInventoryStatusPair("ditolak", loanStatus)).toBe(false);
    }
  });
});

describe("DEC-021 / F-09 — Ticket Status Transition Matrix & Terminal Statuses", () => {
  it("enforces exact allowed & forbidden transitions across all 5 statuses", () => {
    expect(TERMINAL_TICKET_STATUSES).toEqual(["selesai", "ditolak", "dibatalkan"]);
    expect(isTerminalTicketStatus("baru")).toBe(false);
    expect(isTerminalTicketStatus("diproses")).toBe(false);
    expect(isTerminalTicketStatus("selesai")).toBe(true);
    expect(isTerminalTicketStatus("ditolak")).toBe(true);
    expect(isTerminalTicketStatus("dibatalkan")).toBe(true);

    // Explicitly forbidden transitions
    expect(isTicketTransitionAllowed("selesai", "baru")).toBe(false);
    expect(isTicketTransitionAllowed("selesai", "ditolak")).toBe(false);
    expect(isTicketTransitionAllowed("selesai", "dibatalkan")).toBe(false);
    expect(isTicketTransitionAllowed("diproses", "baru")).toBe(false);
    expect(isTicketTransitionAllowed("ditolak", "baru")).toBe(false);
    expect(isTicketTransitionAllowed("ditolak", "selesai")).toBe(false);
    expect(isTicketTransitionAllowed("dibatalkan", "baru")).toBe(false);
    expect(isTicketTransitionAllowed("dibatalkan", "diproses")).toBe(false);
    expect(isTicketTransitionAllowed("dibatalkan", "selesai")).toBe(false);
    expect(isTicketTransitionAllowed("dibatalkan", "ditolak")).toBe(false);

    // Allowed limited re-open
    expect(isTicketTransitionAllowed("selesai", "diproses")).toBe(true);
    expect(isTicketTransitionAllowed("ditolak", "diproses")).toBe(true);

    // Every status is allowed as a no-op to itself, and matches ALLOWED_TICKET_TRANSITIONS
    for (const from of ALL_TICKET_STATUSES) {
      expect(isTicketTransitionAllowed(from, from)).toBe(true);
      for (const to of ALL_TICKET_STATUSES) {
        if (from === to) continue;
        expect(isTicketTransitionAllowed(from, to)).toBe(
          ALLOWED_TICKET_TRANSITIONS[from].includes(to),
        );
      }
    }
  });
});
