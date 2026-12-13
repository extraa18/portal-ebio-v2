import { describe, expect, it } from "vitest";
import {
  DESAIN_FORM_CONFIG,
  KONSUL_FORM_CONFIG,
  SURAT_FORM_CONFIG,
} from "@/modules/forms/registry";

const ALL_SERVICE_FORM_CONFIGS = [
  SURAT_FORM_CONFIG,
  DESAIN_FORM_CONFIG,
  KONSUL_FORM_CONFIG,
] as const;

/**
 * Form Field PII & Public-Summary Governance Guard (migrated from `audit/pii-fields-check.test.ts`
 * during Tahap R1 / F-26).
 *
 * Ensures every new field added to any `configs/*.ts` undergoes an explicit PII decision.
 * NOTE: The two open F-11 assertions below use `it.fails(...)` during Tahap R1 because R1
 * forbids fixing findings; they will be flipped back to `it(...)` in Tahap R4 (F-11).
 */

const SUSPECT_PII_NAME_OR_TYPE_RE =
  /nama|nrp|kontak|whatsapp|phone|email|ketupel|borrower|ditujukan|link|referensi|drive|caption|keterangan|catatan|note/i;

const SUSPECT_PII_TYPES = new Set(["tel", "nrp", "url", "url-list"]);

const REVIEWED_FIELD_DECISIONS: Record<string, { expectedIsPii: boolean; note: string }> = {
  // Surat
  "surat.departemen": { expectedIsPii: false, note: "Unit organisasi, non-PII" },
  "surat.jenisSurat": { expectedIsPii: false, note: "Kategori layanan, non-PII" },
  "surat.namaKegiatan": { expectedIsPii: false, note: "Nama kegiatan organisasi" },
  "surat.ditujukanUntuk": {
    expectedIsPii: true,
    note: "Sering berisi nama/jabatan pribadi penerima surat",
  },
  "surat.tanggalAcara": { expectedIsPii: false, note: "Tanggal acara" },
  "surat.tempat": { expectedIsPii: false, note: "Lokasi acara" },
  "surat.tanpaJamKhusus": { expectedIsPii: false, note: "Flag boolean" },
  "surat.jamMulai": { expectedIsPii: false, note: "Waktu acara" },
  "surat.jamSelesai": { expectedIsPii: false, note: "Waktu acara" },
  "surat.deadlineSurat": { expectedIsPii: false, note: "Tenggat surat" },
  "surat.namaPj": { expectedIsPii: true, note: "Nama pribadi PJ" },
  "surat.nrpPj": { expectedIsPii: true, note: "Nomor induk mahasiswa (NRP) PJ" },
  "surat.kontakPj": { expectedIsPii: true, note: "Nomor WhatsApp pribadi PJ" },
  "surat.namaKetupel": { expectedIsPii: true, note: "Nama pribadi Ketua Pelaksana" },
  "surat.nrpKetupel": { expectedIsPii: true, note: "NRP Ketua Pelaksana" },
  "surat.keteranganTambahan": {
    expectedIsPii: true,
    note: "Teks bebas opsional sering berisi nama/HP/tautan pribadi",
  },

  // Desain
  "desain.departemen": { expectedIsPii: false, note: "Unit organisasi" },
  "desain.namaKegiatan": { expectedIsPii: false, note: "Nama kegiatan" },
  "desain.temaKegiatan": { expectedIsPii: false, note: "Tema kegiatan" },
  "desain.taglineKegiatan": { expectedIsPii: false, note: "Tagline" },
  "desain.tujuanKegiatan": { expectedIsPii: false, note: "Tujuan kegiatan" },
  "desain.jenisDesain": { expectedIsPii: false, note: "Kategori format desain" },
  "desain.dipublikasiDi": { expectedIsPii: false, note: "Kanal publikasi" },
  "desain.tanggalPublikasi": { expectedIsPii: false, note: "Tanggal tayang" },
  "desain.referensiDesain": {
    expectedIsPii: true,
    note: "Tautan Google Drive / Canva pribadi sering menyingkap identitas pemilik akun/foto anggota",
  },
  "desain.caption": {
    expectedIsPii: true,
    note: "Draft caption sering memuat nama/nomor kontak CP pendaftaran atau tautan pribadi",
  },
  "desain.namaPj": { expectedIsPii: true, note: "Nama pribadi PJ" },
  "desain.nrpPj": { expectedIsPii: true, note: "NRP PJ" },
  "desain.kontakPj": { expectedIsPii: true, note: "Nomor WhatsApp PJ" },
  "desain.namaKetupel": { expectedIsPii: true, note: "Nama Ketua Pelaksana" },
  "desain.nrpKetupel": { expectedIsPii: true, note: "NRP Ketua Pelaksana" },

  // Konsul
  "konsul.departemen": { expectedIsPii: false, note: "Unit organisasi" },
  "konsul.namaKegiatan": { expectedIsPii: false, note: "Nama kegiatan" },
  "konsul.temaKegiatan": { expectedIsPii: false, note: "Tema kegiatan" },
  "konsul.tujuanKonsul": { expectedIsPii: false, note: "Topik konsultasi visual" },
  "konsul.linkDesain": {
    expectedIsPii: true,
    note: "Tautan Drive / Canva pribadi milik pengaju",
  },
  "konsul.namaPj": { expectedIsPii: true, note: "Nama pribadi pengaju" },
  "konsul.kontakPj": { expectedIsPii: true, note: "Nomor WhatsApp pengaju" },
};

describe("Form Field PII & Public Summary Governance", () => {
  it("never marks any field as both isPii=true and publicSummary=true", () => {
    const conflicts: string[] = [];
    for (const config of ALL_SERVICE_FORM_CONFIGS) {
      for (const field of config.fields) {
        if (field.isPii && field.publicSummary) {
          conflicts.push(`${config.service}.${field.name}`);
        }
      }
    }
    expect(conflicts).toEqual([]);
  });

  it("requires every field in every form config to have an explicit entry in REVIEWED_FIELD_DECISIONS", () => {
    const unreviewed: string[] = [];
    for (const config of ALL_SERVICE_FORM_CONFIGS) {
      for (const field of config.fields) {
        const key = `${config.service}.${field.name}`;
        if (!(key in REVIEWED_FIELD_DECISIONS)) {
          unreviewed.push(key);
        }
      }
    }
    expect(unreviewed).toEqual([]);
  });

  // Known open regression for F-11 (26 fields omit explicit boolean `isPii`) — flip to `it(...)` in Tahap R4.
  it.fails(
    "requires every field to declare an explicit boolean `isPii` property (never omitted/undefined)",
    () => {
      const missingExplicitIsPii: string[] = [];
      for (const config of ALL_SERVICE_FORM_CONFIGS) {
        for (const field of config.fields) {
          if (typeof field.isPii !== "boolean") {
            missingExplicitIsPii.push(`${config.service}.${field.name}`);
          }
        }
      }
      expect(missingExplicitIsPii).toEqual([]);
    },
  );

  // Known open regression for F-11 (5 PII/Drive fields untagged) — flip to `it(...)` in Tahap R4.
  it.fails("requires every PII-suspected or Drive-link field to be tagged `isPii: true`", () => {
    const untaggedPiiFields: string[] = [];
    for (const config of ALL_SERVICE_FORM_CONFIGS) {
      for (const field of config.fields) {
        const key = `${config.service}.${field.name}`;
        const decision = REVIEWED_FIELD_DECISIONS[key];
        const looksLikePii =
          Boolean(decision?.expectedIsPii) ||
          SUSPECT_PII_TYPES.has(field.type) ||
          (SUSPECT_PII_NAME_OR_TYPE_RE.test(field.name) &&
            key !== "surat.namaKegiatan" &&
            key !== "desain.namaKegiatan" &&
            key !== "konsul.namaKegiatan");

        if (looksLikePii && field.isPii !== true) {
          untaggedPiiFields.push(`${key} (type=${field.type}, isPii=${String(field.isPii)})`);
        }
      }
    }
    expect(untaggedPiiFields).toEqual([]);
  });
});
