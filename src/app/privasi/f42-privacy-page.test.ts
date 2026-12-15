import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { formatRetentionDays } from "./retention-format";

describe("F-42 — /privasi complete disclosures (storage region, dynamic retention, logs, Telegram, browser storage, CP deletion)", () => {
  const privacySrc = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/privasi/page.tsx"),
    "utf8",
  );

  it("discloses storage locations outside Indonesia (Supabase ap-south-1 and Vercel)", () => {
    expect(privacySrc).toContain("ap-south-1");
    expect(privacySrc).toMatch(/Supabase/i);
    expect(privacySrc).toMatch(/Vercel/i);
    expect(privacySrc).toMatch(/luar Indonesia/i);
  });

  it("reads retention periods dynamically from getRetentionPolicy() and formats canonical & custom durations accurately", () => {
    expect(privacySrc).toContain("getRetentionPolicy()");
    expect(privacySrc).toContain("retention.contactAnonymizeAfterDays");
    expect(privacySrc).toContain("retention.returnPhotoRetentionDays");
    expect(privacySrc).toContain("retention.rawClickRetentionDays");
    expect(privacySrc).toContain("retention.ticketRetentionDays");

    expect(formatRetentionDays(90)).toBe("90 hari (3 bulan)");
    expect(formatRetentionDays(180)).toBe("180 hari (6 bulan)");
    expect(formatRetentionDays(365)).toBe("365 hari (12 bulan)");
    expect(formatRetentionDays(730)).toBe("730 hari (2 tahun)");
    expect(formatRetentionDays(120)).toBe("120 hari");
    expect(formatRetentionDays(45)).toBe("45 hari");
  });

  it("discloses tracking token presence in Vercel request logs", () => {
    expect(privacySrc).toMatch(/log.*Vercel|Vercel.*log/i);
    expect(privacySrc).toContain("/lacak/");
  });

  it("discloses Telegram notifications and that already-sent Telegram messages are NOT auto-deleted", () => {
    expect(privacySrc).toMatch(/Telegram/i);
    expect(privacySrc).toMatch(/tidak ikut terhapus/i);
  });

  it("discloses localStorage (30d profile, 24h draft) and sessionStorage (2h confirmation) plus clear button", () => {
    expect(privacySrc).toContain("localStorage");
    expect(privacySrc).toContain("sessionStorage");
    expect(privacySrc).toContain("30 hari");
    expect(privacySrc).toContain("24 jam");
    expect(privacySrc).toContain("30 menit");
    expect(privacySrc).toContain("Hapus data tersimpan");
  });

  it("explains how to request data deletion or correction through service CP", () => {
    expect(privacySrc).toMatch(/CP/i);
    expect(privacySrc).toMatch(/kode tiket/i);
    expect(privacySrc).toMatch(/penghapusan data/i);
  });
});
