import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  ADMIN_STATUS_CHANGED_EVENT_NOTE_LIKE,
  ADMIN_STATUS_CHANGED_EVENT_NOTE_PREFIX,
  formatAdminStatusChangedEventNote,
  formatLoanApprovedEventNote,
  formatLoanCancelledEventNote,
  formatLoanReturnConfirmedEventNote,
  formatTokenRotationEventNote,
  INVENTORY_ADMIN_STANDARD_STATUS_NOTE_LIKES,
  LOAN_APPROVED_EVENT_NOTE_LIKE,
  LOAN_APPROVED_EVENT_NOTE_PREFIX,
  LOAN_CANCELLED_EVENT_NOTE_LIKE,
  LOAN_CANCELLED_EVENT_NOTE_PREFIX,
  LOAN_RETURN_CONFIRMED_EVENT_NOTE_LIKE,
  LOAN_RETURN_CONFIRMED_EVENT_NOTE_PREFIX,
  REQUESTER_RETURN_EVENT_NOTE,
  TOKEN_ROTATION_EVENT_NOTE_LIKE,
  TOKEN_ROTATION_EVENT_NOTE_PREFIX,
} from "./event-notes";

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf-8");
}

function sqlLikeToRegex(likePattern: string): RegExp {
  const escaped = likePattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/%/g, ".*");
  return new RegExp(`^${escaped}$`);
}

describe("Shared ticket_events system note constants & retention LIKE parity", () => {
  it("keeps every formatter output matched by its corresponding SQL LIKE pattern", () => {
    expect(formatTokenRotationEventNote("Admin Utama")).toMatch(
      sqlLikeToRegex(TOKEN_ROTATION_EVENT_NOTE_LIKE),
    );
    expect(formatAdminStatusChangedEventNote("selesai", "Admin Utama")).toMatch(
      sqlLikeToRegex(ADMIN_STATUS_CHANGED_EVENT_NOTE_LIKE),
    );
    expect(formatLoanApprovedEventNote("Admin Utama")).toMatch(
      sqlLikeToRegex(LOAN_APPROVED_EVENT_NOTE_LIKE),
    );
    expect(formatLoanReturnConfirmedEventNote("Admin Utama")).toMatch(
      sqlLikeToRegex(LOAN_RETURN_CONFIRMED_EVENT_NOTE_LIKE),
    );
    expect(formatLoanCancelledEventNote("Admin Utama")).toMatch(
      sqlLikeToRegex(LOAN_CANCELLED_EVENT_NOTE_LIKE),
    );

    expect(INVENTORY_ADMIN_STANDARD_STATUS_NOTE_LIKES).toEqual([
      ADMIN_STATUS_CHANGED_EVENT_NOTE_LIKE,
      LOAN_APPROVED_EVENT_NOTE_LIKE,
      LOAN_RETURN_CONFIRMED_EVENT_NOTE_LIKE,
      LOAN_CANCELLED_EVENT_NOTE_LIKE,
    ]);
  });

  it("ensures retention.ts uses shared constants from @/modules/tickets/event-notes with zero hardcoded LIKE strings", () => {
    const src = readRepoFile("src/modules/admin/retention.ts");
    expect(src).toContain('from "@/modules/tickets/event-notes"');
    expect(src).toContain("TOKEN_ROTATION_EVENT_NOTE_LIKE");
    expect(src).toContain("INVENTORY_ADMIN_STANDARD_STATUS_NOTE_LIKES");
    expect(src).toContain("REQUESTER_RETURN_EVENT_NOTE");
    expect(src).not.toMatch(/not\s+like\s+'/i);

    for (const rawPhrase of [
      TOKEN_ROTATION_EVENT_NOTE_PREFIX,
      ADMIN_STATUS_CHANGED_EVENT_NOTE_PREFIX,
      LOAN_APPROVED_EVENT_NOTE_PREFIX,
      LOAN_RETURN_CONFIRMED_EVENT_NOTE_PREFIX,
      LOAN_CANCELLED_EVENT_NOTE_PREFIX,
      REQUESTER_RETURN_EVENT_NOTE,
    ]) {
      expect(
        src,
        `retention.ts must NOT hardcode "${rawPhrase}" — import from @/modules/tickets/event-notes`,
      ).not.toContain(rawPhrase);
    }
  });

  it("ensures admin/service.ts and inventory/service.ts use shared helpers from @/modules/tickets/event-notes with zero hardcoded duplicates", () => {
    const adminSrc = readRepoFile("src/modules/admin/service.ts");
    expect(adminSrc).toContain('from "@/modules/tickets/event-notes"');
    expect(adminSrc).toContain("formatAdminStatusChangedEventNote(");
    expect(adminSrc).toContain("formatTokenRotationEventNote(");
    expect(adminSrc).not.toContain(ADMIN_STATUS_CHANGED_EVENT_NOTE_PREFIX);
    expect(adminSrc).not.toContain(TOKEN_ROTATION_EVENT_NOTE_PREFIX);

    const inventorySrc = readRepoFile("src/modules/inventory/service.ts");
    expect(inventorySrc).toContain('from "@/modules/tickets/event-notes"');
    expect(inventorySrc).toContain("REQUESTER_RETURN_EVENT_NOTE");
    expect(inventorySrc).toContain("formatLoanApprovedEventNote(");
    expect(inventorySrc).toContain("formatLoanReturnConfirmedEventNote(");
    expect(inventorySrc).toContain("formatLoanCancelledEventNote(");
    expect(inventorySrc).not.toContain(REQUESTER_RETURN_EVENT_NOTE);
    expect(inventorySrc).not.toContain(LOAN_APPROVED_EVENT_NOTE_PREFIX);
    expect(inventorySrc).not.toContain(LOAN_RETURN_CONFIRMED_EVENT_NOTE_PREFIX);
    expect(inventorySrc).not.toContain(LOAN_CANCELLED_EVENT_NOTE_PREFIX);
  });
});
