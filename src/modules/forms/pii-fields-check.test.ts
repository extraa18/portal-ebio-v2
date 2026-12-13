import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { stripPiiFromPayload } from "@/modules/admin/retention";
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
 * Form Field & Non-Form Free-Text PII Governance Guard (F-11 / DEC-009).
 *
 * Enforces:
 * 1. Every field in every form config declares explicit boolean `isPii` and `publicSummary`.
 * 2. Every field's ACTUAL `isPii` matches the reviewed decision in `REVIEWED_FIELD_DECISIONS`.
 * 3. No stale entries remain in `REVIEWED_FIELD_DECISIONS` when a field is removed/renamed.
 * 4. No field is marked both `isPii: true` and `publicSummary: true`.
 * 5. Free-text fields outside form configs (`loans.note`, `loans.return_condition_note`,
 *    `inventaris.payload.note`, `ticket_events.note`) have explicit PII handling & anonymization.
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

/**
 * Explicit PII governance registry for free-text columns & payload keys OUTSIDE `forms/configs/*.ts`.
 */
const NON_FORM_FREE_TEXT_DECISIONS: Record<
  string,
  { strippedOnAnonymize: boolean; exposedOnPublicPages: boolean; note: string }
> = {
  "loans.note": {
    strippedOnAnonymize: true,
    exposedOnPublicPages: false,
    note: "Catatan bebas peminjaman (sering berisi nama/WA pihak lain); dibersihkan saat anonimisasi 6 bulan",
  },
  "loans.return_condition_note": {
    strippedOnAnonymize: true,
    exposedOnPublicPages: false,
    note: "Catatan kondisi pengembalian (sering berisi nama pengembali); dibersihkan saat anonimisasi 6 bulan",
  },
  "inventaris.payload.note": {
    strippedOnAnonymize: true,
    exposedOnPublicPages: false,
    note: "Salinan catatan peminjaman di tickets.payload; dibersihkan oleh stripPiiFromPayload",
  },
  "ticket_events.note": {
    strippedOnAnonymize: false,
    exposedOnPublicPages: true,
    note: "Riwayat progres (publik bila isPublic=true); catatan pengembalian tidak memuat PII pemohon",
  },
};

describe("Form Field & Free-Text PII Governance (F-11)", () => {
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

  it("matches every form field 1-to-1 with REVIEWED_FIELD_DECISIONS (no unreviewed fields, no stale entries, exact isPii match)", () => {
    const actualKeys = new Set<string>();
    const unreviewed: string[] = [];
    const mismatched: string[] = [];

    for (const config of ALL_SERVICE_FORM_CONFIGS) {
      for (const field of config.fields) {
        const key = `${config.service}.${field.name}`;
        actualKeys.add(key);

        const decision = REVIEWED_FIELD_DECISIONS[key];
        if (!decision) {
          unreviewed.push(key);
          continue;
        }
        if (field.isPii !== decision.expectedIsPii) {
          mismatched.push(
            `${key}: actual isPii=${String(field.isPii)}, reviewed expectedIsPii=${String(decision.expectedIsPii)}`,
          );
        }
      }
    }

    const staleEntries = Object.keys(REVIEWED_FIELD_DECISIONS).filter(
      (key) => !actualKeys.has(key),
    );

    expect(unreviewed).toEqual([]);
    expect(mismatched).toEqual([]);
    expect(staleEntries).toEqual([]);
  });

  it("requires every field to declare explicit boolean `isPii` and `publicSummary` properties", () => {
    const missingFlags: string[] = [];
    for (const config of ALL_SERVICE_FORM_CONFIGS) {
      for (const field of config.fields) {
        if (typeof field.isPii !== "boolean") {
          missingFlags.push(`${config.service}.${field.name}: missing boolean isPii`);
        }
        if (typeof field.publicSummary !== "boolean") {
          missingFlags.push(`${config.service}.${field.name}: missing boolean publicSummary`);
        }
      }
    }
    expect(missingFlags).toEqual([]);
  });

  it("requires every PII-suspected or Drive-link field to be tagged `isPii: true`", () => {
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

  it("covers free-text fields outside form configs (loans.note, loans.return_condition_note, inventaris.payload.note) in anonymization & public projection", () => {
    // 1. Registry explicitly documents every non-form free-text column
    expect(Object.keys(NON_FORM_FREE_TEXT_DECISIONS).sort()).toEqual([
      "inventaris.payload.note",
      "loans.note",
      "loans.return_condition_note",
      "ticket_events.note",
    ]);

    // 2. stripPiiFromPayload strips ALL audited PII fields across surat, desain, konsul, and inventaris.note
    const cleanSurat = stripPiiFromPayload("surat", {
      departemen: "MEDFO",
      ditujukanUntuk: "Pak Dosen Rahasia",
      keteranganTambahan: "Hubungi 081234567890",
      namaPj: "Rina",
      kontakPj: "6281234567890",
    });
    expect(cleanSurat).toEqual({ departemen: "MEDFO" });

    const cleanDesain = stripPiiFromPayload("desain", {
      departemen: "MEDFO",
      referensiDesain: ["https://drive.google.com/file/d/private"],
      caption: "CP: Budi 081299999999",
      namaPj: "Rina",
    });
    expect(cleanDesain).toEqual({ departemen: "MEDFO" });

    const cleanKonsul = stripPiiFromPayload("konsul", {
      departemen: "MEDFO",
      linkDesain: "https://canva.com/design/private",
      namaPj: "Rina",
    });
    expect(cleanKonsul).toEqual({ departemen: "MEDFO" });

    const cleanInv = stripPiiFromPayload("inventaris", {
      purpose: "Seminar Nasional",
      borrowDate: "2026-12-01",
      note: "Diambil oleh Andi 081234567890",
    });
    expect(cleanInv).toEqual({
      purpose: "Seminar Nasional",
      borrowDate: "2026-12-01",
    });

    // 3. Retention anonymization clears `loans.note` and `loans.returnConditionNote` in DB
    const retentionSource = fs.readFileSync(path.resolve("src/modules/admin/retention.ts"), "utf8");
    expect(retentionSource).toContain("note: null");
    expect(retentionSource).toContain("returnConditionNote: null");
  });
});
