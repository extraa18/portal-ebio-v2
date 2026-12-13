import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildWhatsAppLink } from "@/modules/tickets/message-template";
import type { CreateServiceTicketResult } from "@/modules/tickets/service";
import {
  clearAllSavedFormData,
  DRAFT_TTL_MS,
  getDraftStorageKey,
  parseExpiringRecord,
  PROFILE_STORAGE_KEY,
  PROFILE_TTL_MS,
  readExpiringRecord,
  writeExpiringRecord,
} from "./requester-storage";
import {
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

describe("F-41 — Browser storage TTLs (30d profile, 24h draft, 2h confirmation) & clear-all button", () => {
  it("defines exact TTL constants: 30 days profile, 24 hours draft, 2 hours session confirmation", () => {
    expect(PROFILE_TTL_MS).toBe(30 * 24 * 60 * 60 * 1000);
    expect(DRAFT_TTL_MS).toBe(24 * 60 * 60 * 1000);
    expect(SUBMISSION_CACHE_TTL_MS).toBe(2 * 60 * 60 * 1000);
  });

  it("expires requester profile after 30 days and auto-removes expired entry", () => {
    const ls = createMemoryStorage();
    const t0 = 1_700_000_000_000;
    writeExpiringRecord(
      PROFILE_STORAGE_KEY,
      { pjName: "Budi", pjWhatsapp: "081234567890" },
      ls,
      t0,
    );

    // Still valid at day 29
    expect(
      readExpiringRecord(PROFILE_STORAGE_KEY, PROFILE_TTL_MS, ls, t0 + 29 * 24 * 60 * 60 * 1000),
    ).toEqual({ pjName: "Budi", pjWhatsapp: "081234567890" });

    // Expired after 30 days + 1ms
    expect(
      readExpiringRecord(PROFILE_STORAGE_KEY, PROFILE_TTL_MS, ls, t0 + PROFILE_TTL_MS + 1),
    ).toEqual({});
    expect(ls.getItem(PROFILE_STORAGE_KEY)).toBeNull();
  });

  it("expires form draft after 24 hours and rejects legacy un-timestamped entries", () => {
    const ls = createMemoryStorage();
    const draftKey = getDraftStorageKey("surat");
    const t0 = 1_700_000_000_000;

    writeExpiringRecord(draftKey, { namaKegiatan: "Rapat Kerja" }, ls, t0);
    expect(readExpiringRecord(draftKey, DRAFT_TTL_MS, ls, t0 + 23 * 60 * 60 * 1000)).toEqual({
      namaKegiatan: "Rapat Kerja",
    });
    expect(readExpiringRecord(draftKey, DRAFT_TTL_MS, ls, t0 + DRAFT_TTL_MS + 1)).toEqual({});
    expect(ls.getItem(draftKey)).toBeNull();

    // Legacy raw object without savedAt envelope is treated as expired
    ls.setItem(draftKey, JSON.stringify({ namaKegiatan: "Legacy" }));
    expect(parseExpiringRecord(ls.getItem(draftKey) ?? "", DRAFT_TTL_MS, t0)).toEqual({});
  });

  it("expires sessionStorage confirmation cache (F-24) after 2 hours", () => {
    const ss = createMemoryStorage();
    const t0 = 1_700_000_000_000;
    const sample = {
      ticket: {
        id: 1,
        code: "SRT-0001",
        service: "surat",
        status: "baru",
        title: "Uji TTL 2 Jam",
        department: "MEDFO",
        dueDate: "2026-12-20",
        createdAt: "2026-12-13T10:00:00.000Z",
      },
      publicTrackingCode: "SRT-0001-abcd2345",
      trackingPath: "/lacak/SRT-0001-abcd2345",
      trackingUrl: "https://example.org/lacak/SRT-0001-abcd2345",
      cpName: "CP Surat",
      whatsapp: buildWhatsAppLink({
        cpWhatsapp: "081234567890",
        fullMessage: "Halo",
        compactMessage: "Halo",
      }),
    } satisfies CreateServiceTicketResult;

    saveLastSubmission("surat", sample, ss, t0);

    // Valid at 1h 59m
    const rawValid = readRawSubmissionCache("surat", ss, t0 + 119 * 60 * 1000);
    expect(
      parseSubmissionCache(rawValid, isValidServiceTicketResult, t0 + 119 * 60 * 1000)?.ticket.code,
    ).toBe("SRT-0001");

    // Expired at 2h + 1ms -> auto-cleared
    const rawExpired = readRawSubmissionCache("surat", ss, t0 + SUBMISSION_CACHE_TTL_MS + 1);
    expect(rawExpired).toBe("");
    expect(
      parseSubmissionCache(
        JSON.stringify({ version: 1, savedAt: t0, data: sample }),
        isValidServiceTicketResult,
        t0 + SUBMISSION_CACHE_TTL_MS + 1,
      ),
    ).toBeNull();
  });

  it("clearAllSavedFormData wipes profile, all form drafts, and all sessionStorage confirmations", () => {
    const ls = createMemoryStorage();
    const ss = createMemoryStorage();
    const t0 = 1_700_000_000_000;

    writeExpiringRecord(PROFILE_STORAGE_KEY, { pjName: "Siti" }, ls, t0);
    writeExpiringRecord(getDraftStorageKey("surat"), { namaKegiatan: "Surat A" }, ls, t0);
    writeExpiringRecord(getDraftStorageKey("desain"), { namaKegiatan: "Desain B" }, ls, t0);
    writeExpiringRecord(getDraftStorageKey("konsul"), { namaKegiatan: "Konsul C" }, ls, t0);
    saveLastSubmission("surat", { dummy: true }, ss, t0);
    saveLastSubmission("inventaris", { dummy: true }, ss, t0);

    clearAllSavedFormData({ localStorage: ls, sessionStorage: ss });

    expect(ls.length).toBe(0);
    expect(ss.length).toBe(0);
  });

  it("exposes 'Hapus data tersimpan' button calling clearAllSavedFormData in FormWizard and InventoryPortal", () => {
    const wizardSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/forms/form-wizard.tsx"),
      "utf8",
    );
    const inventorySrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/inventory/inventory-portal.tsx"),
      "utf8",
    );

    expect(wizardSrc).toContain("clearAllSavedFormData");
    expect(wizardSrc).toContain("Hapus data tersimpan");
    expect(inventorySrc).toContain("clearAllSavedFormData");
    expect(inventorySrc).toContain("Hapus data tersimpan");
  });
});
