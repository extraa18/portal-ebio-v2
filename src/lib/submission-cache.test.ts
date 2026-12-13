import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  clearLastSubmission,
  getSubmissionCacheKey,
  isValidInventoryLoanResult,
  isValidServiceTicketResult,
  parseSubmissionCache,
  readRawSubmissionCache,
  saveLastSubmission,
} from "./submission-cache";

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.get(key) ?? null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, value);
    },
  };
}

describe("F-24 — sessionStorage confirmation persistence across refresh (F5)", () => {
  it("saves, reads, and clears a service ticket confirmation in sessionStorage", () => {
    const storage = createMemoryStorage();
    const sample = {
      ticket: {
        id: 1,
        code: "SRT-0001",
        service: "surat" as const,
        status: "baru" as const,
        title: "Workshop Audit R8",
        department: "MEDFO",
        dueDate: "2026-12-20",
        createdAt: "2026-12-13T10:00:00.000Z",
      },
      publicTrackingCode: "SRT-0001-abcd2345",
      trackingPath: "/lacak/SRT-0001-abcd2345",
      cpName: "CP Surat",
      whatsapp: {
        fullMessage: "Halo CP Surat, tiket SRT-0001",
        waUrl: "https://wa.me/628123?text=Halo",
        isTruncatedForUrl: false,
        hasCpNumber: true,
      },
      telegramQueued: false,
    };

    expect(getSubmissionCacheKey("surat")).toBe("ebio_last_submission_surat_v1");

    saveLastSubmission("surat", sample, storage);
    const raw = readRawSubmissionCache("surat", storage);
    expect(raw).not.toBe("");

    const restored = parseSubmissionCache(raw, isValidServiceTicketResult);
    expect(restored?.ticket.code).toBe("SRT-0001");
    expect(restored?.publicTrackingCode).toBe("SRT-0001-abcd2345");
    expect(restored?.whatsapp.waUrl).toBe("https://wa.me/628123?text=Halo");

    clearLastSubmission("surat", storage);
    expect(readRawSubmissionCache("surat", storage)).toBe("");
    expect(parseSubmissionCache("", isValidServiceTicketResult)).toBeNull();
  });

  it("saves, reads, and clears an inventory loan confirmation in sessionStorage", () => {
    const storage = createMemoryStorage();
    const sample = {
      ticket: {
        id: 2,
        code: "INV-0001",
        loanId: 10,
        status: "diproses" as const,
        loanStatus: "borrowed" as const,
        purpose: "Dokumentasi Seminar",
        department: "MEDFO",
        borrowDate: "2026-12-14",
        dueDate: "2026-12-16",
      },
      publicTrackingCode: "INV-0001-efgh6789",
      trackingPath: "/lacak/INV-0001-efgh6789",
      cpName: "CP Inventaris",
      whatsapp: {
        fullMessage: "Halo CP Inventaris, tiket INV-0001",
        waUrl: "https://wa.me/628456?text=Halo",
        isTruncatedForUrl: false,
        hasCpNumber: true,
      },
      telegramQueued: false,
    };

    saveLastSubmission("inventaris", sample, storage);
    const restored = parseSubmissionCache(
      readRawSubmissionCache("inventaris", storage),
      isValidInventoryLoanResult,
    );
    expect(restored?.ticket.code).toBe("INV-0001");
    expect(restored?.whatsapp.waUrl).toBe("https://wa.me/628456?text=Halo");

    clearLastSubmission("inventaris", storage);
    expect(readRawSubmissionCache("inventaris", storage)).toBe("");
  });

  it("rejects corrupted or structurally invalid sessionStorage payloads safely", () => {
    expect(parseSubmissionCache("{broken json", isValidServiceTicketResult)).toBeNull();
    expect(
      parseSubmissionCache(
        JSON.stringify({ version: 1, data: { ticket: {} } }),
        isValidServiceTicketResult,
      ),
    ).toBeNull();
    expect(
      parseSubmissionCache(JSON.stringify({ version: 2, data: {} }), isValidInventoryLoanResult),
    ).toBeNull();
  });

  it("wires FormWizard and InventoryPortal to sessionStorage cache with 'Buat pengajuan baru' reset button", () => {
    const wizardSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/forms/form-wizard.tsx"),
      "utf8",
    );
    const inventorySrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/inventory/inventory-portal.tsx"),
      "utf8",
    );

    expect(wizardSrc).toContain("saveLastSubmission");
    expect(wizardSrc).toContain("clearLastSubmission");
    expect(wizardSrc).toContain("Buat pengajuan baru");

    expect(inventorySrc).toContain("saveLastSubmission");
    expect(inventorySrc).toContain("clearLastSubmission");
    expect(inventorySrc).toContain("Buat pengajuan baru");
  });
});
