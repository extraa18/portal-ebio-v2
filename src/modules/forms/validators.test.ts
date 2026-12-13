import { describe, expect, it } from "vitest";
import { DESAIN_FORM_CONFIG } from "./configs/desain";
import { KONSUL_FORM_CONFIG } from "./configs/konsul";
import { SURAT_FORM_CONFIG } from "./configs/surat";
import type { DynamicOptionsMap } from "./types";
import {
  countWorkingDaysBetween,
  extractPublicSummaryFields,
  getPiiFieldNames,
  isDateInPastWib,
  isTightDeadlineWib,
  normalizeIndonesianPhone,
  validateFormSubmission,
  validateNrp,
} from "./validators";

const MOCK_DYNAMIC_OPTIONS: DynamicOptionsMap = {
  departments: [
    { value: "BPH", label: "BPH", active: true },
    { value: "MEDFO", label: "MEDFO", active: true },
    { value: "PSDM", label: "PSDM", active: true },
    { value: "OLD_DEPT", label: "Departemen Lama", active: false },
  ],
  letter_types: [
    { value: "Undangan", label: "Undangan", active: true },
    { value: "Peminjaman", label: "Peminjaman", active: true },
    { value: "Sertifikat", label: "Sertifikat", active: true },
  ],
  design_types: [
    { value: "Feed Instagram", label: "Feed Instagram", active: true },
    { value: "Story Instagram", label: "Story Instagram", active: true },
    { value: "Poster / Pamflet", label: "Poster / Pamflet", active: true },
    { value: "OLD_DESIGN", label: "Format Lama", active: false },
  ],
  publication_channels: [
    { value: "Instagram E-BIO", label: "Instagram E-BIO", active: true },
    { value: "WhatsApp", label: "WhatsApp", active: true },
  ],
};

// Fixed reference date: Wednesday, 2026-12-16 10:00 WIB (03:00 UTC)
const FIXED_NOW = new Date("2026-12-16T03:00:00.000Z");

const VALID_SURAT_INPUT: Record<string, unknown> = {
  departemen: "MEDFO",
  jenisSurat: "Undangan",
  namaKegiatan: "Seminar Nasional Beasiswa PENS",
  ditujukanUntuk: "Wakil Direktur Bidang Kemahasiswaan PENS",
  tanggalAcara: "2026-12-28",
  tempat: "Auditorium Gedung Pascasarjana",
  tanpaJamKhusus: false,
  jamMulai: "08:30",
  jamSelesai: "12:00",
  deadlineSurat: "2026-12-22",
  namaPj: "Rina Kartika",
  nrpPj: "2122600001",
  kontakPj: "0812-3456-7890",
  namaKetupel: "Dimas Pratama",
  nrpKetupel: "2122600042",
  keteranganTambahan: "Mohon lampirkan kop surat terbaru.",
};

describe("normalizeIndonesianPhone", () => {
  it("normalizes 08, +628, 628, and formatted Indonesian mobile numbers to 628...", () => {
    expect(normalizeIndonesianPhone("081234567890")).toEqual({
      valid: true,
      normalized: "6281234567890",
    });
    expect(normalizeIndonesianPhone("+62 812-3456-7890")).toEqual({
      valid: true,
      normalized: "6281234567890",
    });
    expect(normalizeIndonesianPhone("6285712345678")).toEqual({
      valid: true,
      normalized: "6285712345678",
    });
    expect(normalizeIndonesianPhone("81234567890")).toEqual({
      valid: true,
      normalized: "6281234567890",
    });
  });

  it("rejects empty, non-Indonesian, non-numeric, or too short/long numbers", () => {
    expect(normalizeIndonesianPhone("").valid).toBe(false);
    expect(normalizeIndonesianPhone("02112345678").valid).toBe(false);
    expect(normalizeIndonesianPhone("0812abc6789").valid).toBe(false);
    expect(normalizeIndonesianPhone("0812345").valid).toBe(false);
    expect(normalizeIndonesianPhone("081234567890123456").valid).toBe(false);
  });
});

describe("validateNrp", () => {
  it("accepts 8 to 12 digit numeric NRP and preserves leading zeros", () => {
    expect(validateNrp("2122600001")).toEqual({ valid: true, normalized: "2122600001" });
    expect(validateNrp("01234567")).toEqual({ valid: true, normalized: "01234567" });
    expect(validateNrp(" 2122 6000 01 ")).toEqual({ valid: true, normalized: "2122600001" });
  });

  it("rejects non-numeric, too short, or too long NRP", () => {
    expect(validateNrp("").valid).toBe(false);
    expect(validateNrp("1234567").valid).toBe(false);
    expect(validateNrp("1234567890123").valid).toBe(false);
    expect(validateNrp("212260000A").valid).toBe(false);
  });
});

describe("working days & WIB deadline checks", () => {
  it("counts Mon-Fri working days accurately across weekends", () => {
    // Wed 16 Dec -> Thu 17 (1), Fri 18 (2), Sat 19 (skip), Sun 20 (skip), Mon 21 (3)
    expect(countWorkingDaysBetween("2026-12-16", "2026-12-18")).toBe(2);
    expect(countWorkingDaysBetween("2026-12-16", "2026-12-20")).toBe(2);
    expect(countWorkingDaysBetween("2026-12-16", "2026-12-21")).toBe(3);
    expect(countWorkingDaysBetween("2026-12-16", "2026-12-16")).toBe(0);
  });

  it("flags past dates and tight deadlines (< 3 working days)", () => {
    expect(isDateInPastWib("2026-12-15", FIXED_NOW)).toBe(true);
    expect(isDateInPastWib("2026-12-16", FIXED_NOW)).toBe(false);

    expect(isTightDeadlineWib("2026-12-18", 3, FIXED_NOW)).toBe(true);
    expect(isTightDeadlineWib("2026-12-20", 3, FIXED_NOW)).toBe(true);
    expect(isTightDeadlineWib("2026-12-21", 3, FIXED_NOW)).toBe(false);
    // Past date is not a tight warning — it's a hard error handled by isDateInPastWib
    expect(isTightDeadlineWib("2026-12-15", 3, FIXED_NOW)).toBe(false);
  });

  it("computes multi-millennium working day spans in O(1) time and rejects dates > 2 years ahead (F-29)", () => {
    const startMs = performance.now();
    const days = countWorkingDaysBetween("2026-12-16", "9999-12-31");
    const elapsedMs = performance.now() - startMs;

    // Must match exact calendar weekday count without looping 2.9 million times
    expect(days).toBe(2080067);
    expect(elapsedMs).toBeLessThan(20);

    // Negative spans match weekday semantics accurately
    expect(countWorkingDaysBetween("2026-12-21", "2026-12-18")).toBe(-1);
    expect(countWorkingDaysBetween("2026-12-19", "2026-12-18")).toBe(-1);
    expect(countWorkingDaysBetween("2026-12-18", "2026-12-16")).toBe(-2);

    // Form submission rejects dates more than 2 years in the future
    const farFuture = validateFormSubmission(
      SURAT_FORM_CONFIG,
      { ...VALID_SURAT_INPUT, tanggalAcara: "9999-12-31", deadlineSurat: "2029-06-01" },
      MOCK_DYNAMIC_OPTIONS,
      { now: FIXED_NOW },
    );
    expect(farFuture.ok).toBe(false);
    if (!farFuture.ok) {
      expect(farFuture.fieldErrors.tanggalAcara).toBeDefined();
      expect(farFuture.fieldErrors.deadlineSurat).toBeDefined();
    }
  });

  it("matches reference day-by-day loop oracle on 5,000 random date pairs (forward, backward, same-day, leap years; F-29)", () => {
    // Deterministic Mulberry32 PRNG for reproducible CI property testing
    let seed = 0xeb102026;
    const nextRand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const referenceLoopWorkingDays = (fromIso: string, toIso: string): number => {
      const [y1, m1, d1] = fromIso.split("-").map(Number);
      const [y2, m2, d2] = toIso.split("-").map(Number);
      const start = new Date(Date.UTC(y1!, m1! - 1, d1!));
      const end = new Date(Date.UTC(y2!, m2! - 1, d2!));
      if (start.getTime() === end.getTime()) return 0;
      const dir = end.getTime() > start.getTime() ? 1 : -1;
      let count = 0;
      const cursor = new Date(start.getTime());
      while (cursor.getTime() !== end.getTime()) {
        cursor.setUTCDate(cursor.getUTCDate() + dir);
        const dow = cursor.getUTCDay();
        if (dow !== 0 && dow !== 6) count += dir;
      }
      return count;
    };

    const MS_PER_DAY = 86_400_000;
    // Span covers 1998..2105 (includes 2000 leap century, 2024/2028 leap years, and 2100 non-leap century)
    const minDayIndex = Math.floor(Date.UTC(1998, 0, 1) / MS_PER_DAY);
    const maxDayIndex = Math.floor(Date.UTC(2105, 11, 31) / MS_PER_DAY);
    const spanDays = maxDayIndex - minDayIndex;

    const toIso = (dayIndex: number) => new Date(dayIndex * MS_PER_DAY).toISOString().slice(0, 10);

    const PAIRS = 5_000;
    for (let i = 0; i < PAIRS; i++) {
      const aIndex = minDayIndex + Math.floor(nextRand() * spanDays);
      // Mix short spans (-30..+30 days) and wider spans (-1200..+1200 days)
      const deltaRange = i % 2 === 0 ? 60 : 2400;
      const delta = Math.floor(nextRand() * (deltaRange + 1)) - Math.floor(deltaRange / 2);
      const bIndex = Math.min(maxDayIndex, Math.max(minDayIndex, aIndex + delta));

      const fromIso = toIso(aIndex);
      const toIsoDate = toIso(bIndex);

      const expected = referenceLoopWorkingDays(fromIso, toIsoDate);
      const actual = countWorkingDaysBetween(fromIso, toIsoDate);
      if (actual !== expected) {
        throw new Error(
          `Mismatch on pair #${i} (${fromIso} -> ${toIsoDate}): expected ${expected}, got ${actual}`,
        );
      }
    }
  });
});

describe("validateFormSubmission on SURAT_FORM_CONFIG", () => {
  it("accepts a complete valid submission and normalizes phone/NRP", () => {
    const outcome = validateFormSubmission(
      SURAT_FORM_CONFIG,
      VALID_SURAT_INPUT,
      MOCK_DYNAMIC_OPTIONS,
      { now: FIXED_NOW },
    );

    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.data.kontakPj).toBe("6281234567890");
      expect(outcome.data.nrpPj).toBe("2122600001");
      expect(outcome.warnings).toHaveLength(0);
    }
  });

  it("rejects inactive or tampered dynamic options for departemen and jenisSurat", () => {
    const outcome = validateFormSubmission(
      SURAT_FORM_CONFIG,
      { ...VALID_SURAT_INPUT, departemen: "OLD_DEPT", jenisSurat: "Surat Palsu" },
      MOCK_DYNAMIC_OPTIONS,
      { now: FIXED_NOW },
    );

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.fieldErrors.departemen).toBeDefined();
      expect(outcome.fieldErrors.jenisSurat).toBeDefined();
    }
  });

  it("allows empty jamMulai/jamSelesai when tanpaJamKhusus is checked", () => {
    const outcome = validateFormSubmission(
      SURAT_FORM_CONFIG,
      {
        ...VALID_SURAT_INPUT,
        jenisSurat: "Sertifikat",
        tanpaJamKhusus: true,
        jamMulai: "",
        jamSelesai: "",
      },
      MOCK_DYNAMIC_OPTIONS,
      { now: FIXED_NOW },
    );

    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.data.tanpaJamKhusus).toBe(true);
      expect(outcome.data.jamMulai).toBe("");
      expect(outcome.data.jamSelesai).toBe("");
    }
  });

  it("rejects jamSelesai earlier than jamMulai", () => {
    const outcome = validateFormSubmission(
      SURAT_FORM_CONFIG,
      { ...VALID_SURAT_INPUT, jamMulai: "14:00", jamSelesai: "10:00" },
      MOCK_DYNAMIC_OPTIONS,
      { now: FIXED_NOW },
    );

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.fieldErrors.jamSelesai).toContain("lebih awal");
    }
  });

  it("rejects past deadlineSurat and emits non-blocking warning when < 3 working days", () => {
    const pastOutcome = validateFormSubmission(
      SURAT_FORM_CONFIG,
      { ...VALID_SURAT_INPUT, deadlineSurat: "2026-12-15" },
      MOCK_DYNAMIC_OPTIONS,
      { now: FIXED_NOW },
    );
    expect(pastOutcome.ok).toBe(false);
    if (!pastOutcome.ok) {
      expect(pastOutcome.fieldErrors.deadlineSurat).toContain("masa lalu");
    }

    const tightOutcome = validateFormSubmission(
      SURAT_FORM_CONFIG,
      { ...VALID_SURAT_INPUT, deadlineSurat: "2026-12-18" },
      MOCK_DYNAMIC_OPTIONS,
      { now: FIXED_NOW },
    );
    expect(tightOutcome.ok).toBe(true);
    if (tightOutcome.ok) {
      expect(tightOutcome.warnings).toHaveLength(1);
      expect(tightOutcome.warnings[0]?.field).toBe("deadlineSurat");
    }
  });

  it("tags all personal identity fields as PII and excludes every PII key from public summary", () => {
    const piiKeys = getPiiFieldNames(SURAT_FORM_CONFIG);
    expect(piiKeys).toEqual(
      expect.arrayContaining(["namaPj", "nrpPj", "kontakPj", "namaKetupel", "nrpKetupel"]),
    );

    const summary = extractPublicSummaryFields(SURAT_FORM_CONFIG, VALID_SURAT_INPUT);
    const serialized = JSON.stringify(summary);
    expect(serialized).not.toContain("Rina Kartika");
    expect(serialized).not.toContain("2122600001");
    expect(serialized).not.toContain("0812");
    expect(serialized).not.toContain("Dimas Pratama");
    expect(serialized).not.toContain("2122600042");
    expect(summary.map((s) => s.label)).toEqual(["Departemen", "Jenis Surat", "Tanggal Acara"]);
  });
});

describe("validateFormSubmission on DESAIN_FORM_CONFIG & KONSUL_FORM_CONFIG", () => {
  const VALID_DESAIN_INPUT: Record<string, unknown> = {
    departemen: "PSDM",
    namaKegiatan: "Open Recruitment E-BIO 2026",
    temaKegiatan: "Bertumbuh Bersama dalam Kontribusi",
    taglineKegiatan: "#LangkahNyataEBIO",
    tujuanKegiatan: "Mengajak penerima KIP-K PENS bergabung di kepanitiaan.",
    jenisDesain: ["Feed Instagram", "Story Instagram"],
    dipublikasiDi: ["Instagram E-BIO", "WhatsApp"],
    tanggalPublikasi: "2026-12-23",
    referensiDesain: ["https://drive.google.com/drive/folders/abc", "https://pinterest.com/pin/1"],
    caption: "",
    namaPj: "Rina Kartika",
    nrpPj: "2122600001",
    kontakPj: "081234567890",
    namaKetupel: "Dimas Pratama",
    nrpKetupel: "2122600042",
  };

  it("validates Request Desain with multi-tiles, multi-URL references, and tight publication warning", () => {
    const okOutcome = validateFormSubmission(
      DESAIN_FORM_CONFIG,
      VALID_DESAIN_INPUT,
      MOCK_DYNAMIC_OPTIONS,
      { now: FIXED_NOW },
    );
    expect(okOutcome.ok).toBe(true);
    if (okOutcome.ok) {
      expect(okOutcome.data.jenisDesain).toEqual(["Feed Instagram", "Story Instagram"]);
      expect(okOutcome.data.referensiDesain).toHaveLength(2);
      expect(okOutcome.warnings).toHaveLength(0);
    }

    const tightOutcome = validateFormSubmission(
      DESAIN_FORM_CONFIG,
      { ...VALID_DESAIN_INPUT, tanggalPublikasi: "2026-12-18" },
      MOCK_DYNAMIC_OPTIONS,
      { now: FIXED_NOW },
    );
    expect(tightOutcome.ok).toBe(true);
    if (tightOutcome.ok) {
      expect(tightOutcome.warnings).toHaveLength(1);
      expect(tightOutcome.warnings[0]?.field).toBe("tanggalPublikasi");
    }
  });

  it("rejects tampered multi-tiles options and invalid reference URLs", () => {
    const badOutcome = validateFormSubmission(
      DESAIN_FORM_CONFIG,
      {
        ...VALID_DESAIN_INPUT,
        jenisDesain: ["Feed Instagram", "OLD_DESIGN"],
        referensiDesain: ["javascript:alert(1)"],
      },
      MOCK_DYNAMIC_OPTIONS,
      { now: FIXED_NOW },
    );
    expect(badOutcome.ok).toBe(false);
    if (!badOutcome.ok) {
      expect(badOutcome.fieldErrors.jenisDesain).toBeDefined();
      expect(badOutcome.fieldErrors.referensiDesain).toBeDefined();
    }
  });

  it("extracts non-PII array highlights for Request Desain without leaking PII", () => {
    const pii = getPiiFieldNames(DESAIN_FORM_CONFIG);
    expect(pii).toEqual(
      expect.arrayContaining(["namaPj", "nrpPj", "kontakPj", "namaKetupel", "nrpKetupel"]),
    );

    const summary = extractPublicSummaryFields(DESAIN_FORM_CONFIG, VALID_DESAIN_INPUT);
    expect(summary).toEqual([
      { label: "Departemen", value: "PSDM" },
      { label: "Jenis Desain", value: "Feed Instagram, Story Instagram" },
      { label: "Platform Publikasi", value: "Instagram E-BIO, WhatsApp" },
    ]);
    expect(JSON.stringify(summary)).not.toContain("Rina Kartika");
    expect(JSON.stringify(summary)).not.toContain("081234567890");
  });

  it("validates Konsul Desain with optional linkDesain and hides requester contact from public summary", () => {
    const validKonsul = {
      departemen: "MEDFO",
      namaKegiatan: "E-BIO Mengajar 2026",
      temaKegiatan: "Ceria & Ramah Anak",
      tujuanKonsul: "Diskusi palet warna dan hierarki poster utama.",
      linkDesain: "",
      namaPj: "Nadia Putri",
      kontakPj: "085712345678",
    };

    const outcome = validateFormSubmission(KONSUL_FORM_CONFIG, validKonsul, MOCK_DYNAMIC_OPTIONS, {
      now: FIXED_NOW,
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.data.kontakPj).toBe("6285712345678");
    }

    const summary = extractPublicSummaryFields(KONSUL_FORM_CONFIG, validKonsul);
    expect(summary).toEqual([
      { label: "Departemen", value: "MEDFO" },
      { label: "Tema", value: "Ceria & Ramah Anak" },
    ]);
    expect(JSON.stringify(summary)).not.toContain("Nadia Putri");
    expect(JSON.stringify(summary)).not.toContain("0857");
  });

  it("rejects NUL bytes and ASCII control characters, and strips Unicode BiDi overrides (F-31)", () => {
    const withNull = validateFormSubmission(
      SURAT_FORM_CONFIG,
      { ...VALID_SURAT_INPUT, namaKegiatan: "Seminar\u0000Jahat" },
      MOCK_DYNAMIC_OPTIONS,
      { now: FIXED_NOW },
    );
    expect(withNull.ok).toBe(false);
    if (!withNull.ok) {
      expect(withNull.fieldErrors.namaKegiatan).toBeDefined();
    }

    const withEsc = validateFormSubmission(
      SURAT_FORM_CONFIG,
      { ...VALID_SURAT_INPUT, keteranganTambahan: "Catatan\u001b[31mMerah" },
      MOCK_DYNAMIC_OPTIONS,
      { now: FIXED_NOW },
    );
    expect(withEsc.ok).toBe(false);
    if (!withEsc.ok) {
      expect(withEsc.fieldErrors.keteranganTambahan).toBeDefined();
    }

    // Legitimate multiline newlines in textarea remain allowed while BiDi overrides are stripped
    const withBidiAndNewline = validateFormSubmission(
      SURAT_FORM_CONFIG,
      {
        ...VALID_SURAT_INPUT,
        namaKegiatan: "Seminar \u202Eterbalik\u202C E-BIO",
        keteranganTambahan: "Baris 1\nBaris 2 \u2066isolasi\u2069",
      },
      MOCK_DYNAMIC_OPTIONS,
      { now: FIXED_NOW },
    );
    expect(withBidiAndNewline.ok).toBe(true);
    if (withBidiAndNewline.ok) {
      expect(withBidiAndNewline.data.namaKegiatan).toBe("Seminar terbalik E-BIO");
      expect(withBidiAndNewline.data.keteranganTambahan).toBe("Baris 1\nBaris 2 isolasi");
    }
  });
});
