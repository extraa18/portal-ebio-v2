import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { CreateInventoryLoanResult } from "@/modules/inventory/service";
import { buildWhatsAppLink } from "@/modules/tickets/message-template";
import type { CreateServiceTicketResult } from "@/modules/tickets/service";
import {
  clearLastSubmission,
  getSubmissionCacheKey,
  isValidInventoryLoanResult,
  isValidServiceTicketResult,
  parseSubmissionCache,
  readRawSubmissionCache,
  saveLastSubmission,
  SUBMISSION_CACHE_TTL_MS,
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
  it("saves, reads, and clears a real CreateServiceTicketResult confirmation in sessionStorage", () => {
    const storage = createMemoryStorage();
    const whatsapp = buildWhatsAppLink({
      cpWhatsapp: "081234567890",
      fullMessage: "Halo CP Surat, tiket SRT-0001",
      compactMessage: "Halo CP Surat, tiket SRT-0001",
    });
    const sample = {
      ticket: {
        id: 1,
        code: "SRT-0001",
        service: "surat",
        status: "baru",
        title: "Workshop Audit R8",
        department: "MEDFO",
        dueDate: "2026-12-20",
        createdAt: "2026-12-13T10:00:00.000Z",
      },
      publicTrackingCode: "SRT-0001-abcd2345",
      trackingPath: "/lacak/SRT-0001-abcd2345",
      trackingUrl: "https://example.org/lacak/SRT-0001-abcd2345",
      cpName: "CP Surat",
      whatsapp,
    } satisfies CreateServiceTicketResult;

    expect(getSubmissionCacheKey("surat")).toBe("ebio_last_submission_surat_v1");

    saveLastSubmission("surat", sample, storage);
    const raw = readRawSubmissionCache("surat", storage);
    expect(raw).not.toBe("");

    const restored = parseSubmissionCache(raw, isValidServiceTicketResult);
    expect(restored?.ticket.code).toBe("SRT-0001");
    expect(restored?.publicTrackingCode).toBe("SRT-0001-abcd2345");
    expect(restored?.whatsapp.waUrl).toContain("https://wa.me/6281234567890?text=");
    expect(restored?.whatsapp.waUrl).toContain(
      encodeURIComponent("https://example.org/lacak/SRT-0001-abcd2345"),
    );
    expect(restored?.whatsapp.wasCompacted).toBe(true);

    clearLastSubmission("surat", storage);
    expect(readRawSubmissionCache("surat", storage)).toBe("");
    expect(parseSubmissionCache("", isValidServiceTicketResult)).toBeNull();
  });

  it("saves, reads, and clears a real CreateInventoryLoanResult confirmation in sessionStorage", () => {
    const storage = createMemoryStorage();
    const whatsapp = buildWhatsAppLink({
      cpWhatsapp: "081234567891",
      fullMessage: "Halo CP Inventaris, tiket INV-0001",
      compactMessage: "Halo CP Inventaris, tiket INV-0001",
    });
    const sample = {
      loanId: 10,
      ticket: {
        id: 2,
        code: "INV-0001",
        status: "diproses",
        loanStatus: "borrowed",
        purpose: "Dokumentasi Seminar",
        department: "MEDFO",
        borrowDate: "2026-12-14",
        dueDate: "2026-12-16",
        items: [{ itemId: 1, itemName: "Kamera Sony A6400", qty: 1 }],
      },
      publicTrackingCode: "INV-0001-efgh6789",
      trackingPath: "/lacak/INV-0001-efgh6789",
      trackingUrl: "https://example.org/lacak/INV-0001-efgh6789",
      cpName: "CP Inventaris",
      whatsapp,
    } satisfies CreateInventoryLoanResult;

    saveLastSubmission("inventaris", sample, storage);
    const restored = parseSubmissionCache(
      readRawSubmissionCache("inventaris", storage),
      isValidInventoryLoanResult,
    );
    expect(restored?.ticket.code).toBe("INV-0001");
    expect(restored?.whatsapp.waUrl).toContain("https://wa.me/6281234567891?text=");
    expect(restored?.whatsapp.waUrl).toContain(
      encodeURIComponent("https://example.org/lacak/INV-0001-efgh6789"),
    );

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
      parseSubmissionCache(
        JSON.stringify({ version: 1, savedAt: Date.now(), data: {} }),
        isValidInventoryLoanResult,
      ),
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

  it("D10 / NEW-07: enforces 30-minute TTL and strips requester name, NRP, phone, and Drive links from sessionStorage (both service tickets and inventory loans)", () => {
    expect(SUBMISSION_CACHE_TTL_MS).toBe(30 * 60 * 1000);

    const storage = createMemoryStorage();
    const canaryName = "Budi Canary PJ";
    const canaryNrp = "3124609999";
    const canaryPhone = "081288887777";
    const canaryDrive = "https://drive.google.com/file/d/rahasia-canary";
    const cpWhatsapp = "628111222333";

    const fullMsgWithPii = [
      "Halo Sekretaris E-BIO,",
      "*[SRT-0099] PERMINTAAN SURAT*",
      `• *PJ:* ${canaryName}`,
      `• *NRP PJ:* ${canaryNrp}`,
      `• *WA PJ:* ${canaryPhone}`,
      `• *Link:* ${canaryDrive}`,
      "*Lacak status:* https://example.org/lacak/SRT-0099-k7m2x9q4",
    ].join("\n");

    const sampleTicket: CreateServiceTicketResult = {
      ticket: {
        id: 99,
        code: "SRT-0099",
        service: "surat",
        status: "baru",
        title: "Workshop D10",
        department: "MEDFO",
        dueDate: "2026-12-25",
        createdAt: "2026-12-15T10:00:00.000Z",
      },
      publicTrackingCode: "SRT-0099-k7m2x9q4",
      trackingPath: "/lacak/SRT-0099-k7m2x9q4",
      trackingUrl: "https://example.org/lacak/SRT-0099-k7m2x9q4",
      cpName: "Sekretaris E-BIO",
      whatsapp: buildWhatsAppLink({
        cpWhatsapp,
        fullMessage: fullMsgWithPii,
        compactMessage: "Halo ringkas https://example.org/lacak/SRT-0099-k7m2x9q4",
      }),
    };

    saveLastSubmission("surat", sampleTicket, storage);
    const rawTicket = storage.getItem(getSubmissionCacheKey("surat")) ?? "";
    expect(rawTicket).toContain("SRT-0099");
    expect(rawTicket).toContain("/lacak/SRT-0099-k7m2x9q4");
    expect(rawTicket).toContain(cpWhatsapp);
    expect(rawTicket).not.toContain(canaryName);
    expect(rawTicket).not.toContain(canaryNrp);
    expect(rawTicket).not.toContain(canaryPhone);
    expect(rawTicket).not.toContain("drive.google.com");
    expect(decodeURIComponent(rawTicket)).not.toContain(canaryName);
    expect(decodeURIComponent(rawTicket)).not.toContain(canaryNrp);
    expect(decodeURIComponent(rawTicket)).not.toContain(canaryPhone);

    // Inventory loan: must also strip borrower name & phone canaries from sessionStorage
    const canaryBorrower = "Ani Peminjam Canary";
    const canaryBorrowerWa = "081255554444";
    const invFullMsg = `*[INV-0077] PEMINJAMAN*\n• *Peminjam:* ${canaryBorrower} (${canaryBorrowerWa})\n*Lacak status:* https://example.org/lacak/INV-0077-mn3p4q5r`;
    const sampleLoan: CreateInventoryLoanResult = {
      loanId: 77,
      ticket: {
        id: 77,
        code: "INV-0077",
        status: "diproses",
        loanStatus: "borrowed",
        purpose: "Dokumentasi D10",
        department: "MEDFO",
        borrowDate: "2026-12-20",
        dueDate: "2026-12-22",
        items: [{ itemId: 1, itemName: "Kamera A6400", qty: 1 }],
      },
      publicTrackingCode: "INV-0077-mn3p4q5r",
      trackingPath: "/lacak/INV-0077-mn3p4q5r",
      trackingUrl: "https://example.org/lacak/INV-0077-mn3p4q5r",
      cpName: "PJ Inventaris",
      whatsapp: buildWhatsAppLink({
        cpWhatsapp: "628111222444",
        fullMessage: invFullMsg,
        compactMessage: "Halo ringkas INV-0077",
      }),
    };

    saveLastSubmission("inventaris", sampleLoan, storage);
    const rawLoan = storage.getItem(getSubmissionCacheKey("inventaris")) ?? "";
    expect(rawLoan).toContain("INV-0077");
    expect(rawLoan).toContain("628111222444");
    expect(rawLoan).not.toContain(canaryBorrower);
    expect(rawLoan).not.toContain(canaryBorrowerWa);
    expect(decodeURIComponent(rawLoan)).not.toContain(canaryBorrower);
    expect(decodeURIComponent(rawLoan)).not.toContain(canaryBorrowerWa);
  });
});
