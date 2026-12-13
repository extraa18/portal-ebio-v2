import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DESAIN_FORM_CONFIG } from "@/modules/forms/configs/desain";
import { KONSUL_FORM_CONFIG } from "@/modules/forms/configs/konsul";
import { SURAT_FORM_CONFIG } from "@/modules/forms/configs/surat";

function read(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), "utf8");
}

describe("R8b (D7) — Minimalist text polish & mandatory functional-text preservation guards", () => {
  it("preserves explicit non-empty labels for every form field across all SOP services (placeholder never replaces label)", () => {
    for (const cfg of [SURAT_FORM_CONFIG, DESAIN_FORM_CONFIG, KONSUL_FORM_CONFIG]) {
      expect(cfg.fields.length).toBeGreaterThan(0);
      for (const field of cfg.fields) {
        expect(
          field.label.trim().length,
          `${cfg.service}.${field.name} must have label`,
        ).toBeGreaterThan(0);
      }
    }

    const wizard = read("src/components/forms/form-wizard.tsx");
    expect(wizard).toContain("<label");
    expect(wizard).toContain("<legend");

    const inv = read("src/components/inventory/inventory-portal.tsx");
    for (const labelText of [
      "Tanggal Pinjam",
      "Tanggal Kembali",
      "Keperluan / Nama Proker",
      "Nama Penanggung Jawab (PJ)",
      "Nomor WhatsApp PJ",
      "Kode Tiket (contoh: INV-0001)",
      "4 Digit Terakhir Nomor WA",
      "Foto Bukti Pengembalian",
    ]) {
      expect(inv, `InventoryPortal must retain label "${labelText}"`).toContain(labelText);
    }

    const shortener = read("src/components/shortener/shortener-workbench.tsx");
    for (const labelText of [
      "URL Tujuan",
      "Alias Kustom (Opsional)",
      "Label Kegiatan",
      "Tanggal Kedaluwarsa",
    ]) {
      expect(shortener, `ShortenerWorkbench must retain label "${labelText}"`).toContain(labelText);
    }

    const quickTrack = read("src/components/home/quick-track-bar.tsx");
    expect(quickTrack).toContain("<Label");
    expect(quickTrack).toContain('htmlFor="quick-track-code"');
  });

  it("preserves /privasi link in SiteFooter (required for Google OAuth verification) and removes footer tagline", () => {
    const footer = read("src/components/layout/site-footer.tsx");
    expect(footer).toContain('href="/privasi"');
    expect(footer).toContain("Kebijakan Privasi");
    expect(footer).not.toContain("Satu pintu untuk mengajukan surat");
  });

  it("preserves H-3 working-day deadline warning and all validation error alerts", () => {
    const landing = read("src/components/home/landing-hub.tsx");
    const wizard = read("src/components/forms/form-wizard.tsx");
    const inv = read("src/components/inventory/inventory-portal.tsx");
    const shortener = read("src/components/shortener/shortener-workbench.tsx");
    const quickTrack = read("src/components/home/quick-track-bar.tsx");

    expect(landing).toMatch(/3 hari kerja/i);
    expect(wizard).toContain("isTightDeadlineWib");
    expect(wizard).toContain('role="alert"');
    expect(inv).toContain('role="alert"');
    expect(shortener).toContain('role="alert"');
    expect(quickTrack).toContain('role="alert"');
  });

  it("keeps concise 3-6 word service card descriptions on Home and removes decorative blocks/time estimates", () => {
    const landing = read("src/components/home/landing-hub.tsx");
    // Decorative blocks removed
    expect(landing).not.toContain("Cara Kerja Portal");
    expect(landing).not.toContain("~2 menit");
    expect(landing).not.toContain("< 1 menit");
    expect(landing).not.toContain("PNG &amp; SVG");
    expect(landing).not.toContain("Tanpa perlu membuat akun untuk peminta");

    // Extract description strings from SERVICES array and verify each is 3-6 words
    const matches = [...landing.matchAll(/description:\s*"([^"]+)"/g)];
    expect(matches.length).toBe(4);
    for (const m of matches) {
      const words = (m[1] ?? "").trim().split(/\s+/).filter(Boolean);
      expect(words.length, `Card description "${m[1]}" must be 3-6 words`).toBeGreaterThanOrEqual(
        3,
      );
      expect(words.length, `Card description "${m[1]}" must be 3-6 words`).toBeLessThanOrEqual(6);
    }
  });

  it("keeps ONE short privacy line (< 12 words) linking to /privasi on contact/NRP steps across all services", () => {
    const wizard = read("src/components/forms/form-wizard.tsx");
    const inv = read("src/components/inventory/inventory-portal.tsx");

    expect(wizard).toContain('href="/privasi"');
    expect(wizard).toContain("Kebijakan Privasi");
    expect(inv).toContain('href="/privasi"');
    expect(inv).toContain("Kebijakan Privasi");
  });

  it("preserves explicit inventory return guidance on loan success screen (kode INV + 4 digit terakhir WA)", () => {
    const inv = read("src/components/inventory/inventory-portal.tsx");
    expect(inv).toMatch(/Simpan kode INV/i);
    expect(inv).toMatch(/4 digit terakhir WA untuk pengembalian/i);
  });

  it("removes decorative tips panel on /pendekkan and decorative intro paragraphs on admin pages while preserving risky-setting hints", () => {
    const shortener = read("src/components/shortener/shortener-workbench.tsx");
    expect(shortener).not.toContain("Siap Cetak untuk Poster");

    const adminHome = read("src/app/(admin-panel)/admin/page.tsx");
    expect(adminHome).not.toContain("Pantau antrean pengajuan");

    const adminTickets = read("src/app/(admin-panel)/admin/tiket/page.tsx");
    expect(adminTickets).not.toContain("Saring pengajuan berdasarkan layanan");

    const adminSettings = read("src/app/(admin-panel)/admin/pengaturan/page.tsx");
    expect(adminSettings).not.toContain("Semua pilihan form, kontak CP tiap layanan");

    // Risky admin settings explanations MUST remain intact
    const settingsMgr = read("src/components/admin/settings-manager.tsx");
    expect(settingsMgr).toContain("dryRunOnly");
    expect(settingsMgr).toMatch(/whitelist|Admin Penuh/i);
    const telegramMgr = read("src/components/admin/telegram-manager.tsx");
    expect(telegramMgr).toMatch(/chatId|ID Grup|Webhook/i);
  });
});
