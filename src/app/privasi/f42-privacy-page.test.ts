import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("F-42 — /privasi complete disclosures (storage region, retention, logs, Telegram, browser storage, CP deletion)", () => {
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

  it("summarizes all retention periods matching configured defaults (180d, 90d, 365d, 730d)", () => {
    expect(privacySrc).toContain("180 hari");
    expect(privacySrc).toContain("90 hari");
    expect(privacySrc).toContain("365 hari");
    expect(privacySrc).toContain("730 hari");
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
    expect(privacySrc).toContain("2 jam");
    expect(privacySrc).toContain("Hapus data tersimpan");
  });

  it("explains how to request data deletion or correction through service CP", () => {
    expect(privacySrc).toMatch(/CP/i);
    expect(privacySrc).toMatch(/kode tiket/i);
    expect(privacySrc).toMatch(/penghapusan data/i);
  });
});
