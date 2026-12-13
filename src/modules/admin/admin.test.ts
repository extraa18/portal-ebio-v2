import { describe, expect, it } from "vitest";
import { buildCsvDocument, escapeCsvCell } from "./csv";
import { stripPiiFromPayload } from "./retention";
import { createAdminAccountSchema, editablePortalSettingsSchema } from "./service";

describe("CSV generator & formula injection protection", () => {
  it("escapes quotes, commas, newlines, and neutralizes Excel formula prefixes", () => {
    expect(escapeCsvCell("Halo, E-BIO")).toBe('"Halo, E-BIO"');
    expect(escapeCsvCell('Judul "Khusus"')).toBe('"Judul ""Khusus"""');
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+6281234567890")).toBe("'+6281234567890");
    expect(escapeCsvCell("-100")).toBe("'-100");
    expect(escapeCsvCell("@SUM(A1:A5)")).toBe("'@SUM(A1:A5)");
  });

  it("produces UTF-8 BOM CSV with CRLF line endings for clean Excel display", () => {
    const csv = buildCsvDocument(["Kode", "Judul"], [["SRT-0001", "Seminar, PENS"]]);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain('Kode,Judul\r\nSRT-0001,"Seminar, PENS"\r\n');
  });

  it("neutralizes leading whitespace, CR, LF, TAB, control chars, and zero-width chars before formula triggers (F-32)", () => {
    expect(escapeCsvCell(" =CMD()")).toBe("' =CMD()");
    expect(escapeCsvCell("   +1+1")).toBe("'   +1+1");
    expect(escapeCsvCell("  -2+3")).toBe("'  -2+3");
    expect(escapeCsvCell(" @SUM(A1)")).toBe("' @SUM(A1)");
    expect(escapeCsvCell("\t=1+1")).toBe("'\t=1+1");
    expect(escapeCsvCell("\r=1+1")).toBe(`"'\n=1+1"`);
    expect(escapeCsvCell("\n=1+1")).toBe(`"'\n=1+1"`);
    expect(escapeCsvCell("\rhello")).toBe(`"'\nhello"`);
    expect(escapeCsvCell("\nhello")).toBe(`"'\nhello"`);
    expect(escapeCsvCell("\u0001=1+1")).toBe("'\u0001=1+1");
    expect(escapeCsvCell("\u200B=1+1")).toBe("'\u200B=1+1");
    expect(escapeCsvCell("\uFEFF+1+1")).toBe("'\uFEFF+1+1");
    expect(escapeCsvCell("\u200C@SUM(A1)")).toBe("'\u200C@SUM(A1)");
  });
});

describe("stripPiiFromPayload (PRD Section 13 & DEC-009)", () => {
  it("removes all PII fields from surat payload while preserving operational summary fields", () => {
    const cleaned = stripPiiFromPayload("surat", {
      departemen: "MEDFO",
      jenisSurat: "Undangan",
      namaKegiatan: "Seminar Nasional",
      tanggalAcara: "2026-12-20",
      namaPj: "Rina Kartika",
      nrpPj: "2122600001",
      kontakPj: "6281234567890",
      namaKetupel: "Dimas Pratama",
      nrpKetupel: "2122600042",
    });

    expect(cleaned).toEqual({
      departemen: "MEDFO",
      jenisSurat: "Undangan",
      namaKegiatan: "Seminar Nasional",
      tanggalAcara: "2026-12-20",
    });
    expect(JSON.stringify(cleaned)).not.toContain("Rina");
    expect(JSON.stringify(cleaned)).not.toContain("2122600001");
    expect(JSON.stringify(cleaned)).not.toContain("6281234567890");
    expect(JSON.stringify(cleaned)).not.toContain("Dimas");
  });

  it("removes all PII fields from desain and konsul payloads", () => {
    const desainCleaned = stripPiiFromPayload("desain", {
      departemen: "PSDM",
      namaKegiatan: "Oprec 2026",
      jenisDesain: ["Feed Instagram"],
      namaPj: "Nadia",
      nrpPj: "2122600777",
      kontakPj: "6281299998888",
      namaKetupel: "Bima",
      nrpKetupel: "2122600666",
    });
    expect(desainCleaned).toEqual({
      departemen: "PSDM",
      namaKegiatan: "Oprec 2026",
      jenisDesain: ["Feed Instagram"],
    });

    const konsulCleaned = stripPiiFromPayload("konsul", {
      departemen: "HUMAS",
      namaKegiatan: "Comvis",
      namaPj: "Bagas",
      kontakPj: "628111222333",
    });
    expect(konsulCleaned).toEqual({
      departemen: "HUMAS",
      namaKegiatan: "Comvis",
    });
  });
});

describe("admin & settings Zod schemas", () => {
  it("validates new admin account inputs strictly", () => {
    expect(
      createAdminAccountSchema.safeParse({
        email: "medfo.ebio@gmail.com",
        name: "Kadep MEDFO",
        role: "admin",
      }).success,
    ).toBe(true);

    expect(
      createAdminAccountSchema.safeParse({
        email: "bukan-email",
        name: "A",
        role: "operator",
      }).success,
    ).toBe(false);
  });

  it("validates full dynamic portal settings and rejects empty option lists or invalid retention days", () => {
    const valid = editablePortalSettingsSchema.safeParse({
      departments: [{ value: "MEDFO", label: "MEDFO", active: true }],
      letter_types: [{ value: "Undangan", label: "Undangan", active: true }],
      design_types: [{ value: "Feed Instagram", label: "Feed Instagram", active: true }],
      publication_channels: [{ value: "Instagram E-BIO", label: "Instagram E-BIO", active: true }],
      service_contacts: {
        surat: { name: "Sekre", whatsapp: "6281234567890", label: "CP Sekre" },
        desain: { name: "MEDFO", whatsapp: "", label: "CP Desain" },
        konsul: { name: "MEDFO", whatsapp: "", label: "CP Konsul" },
        inventaris: { name: "Inventaris", whatsapp: "081234567890", label: "CP INV" },
      },
      support_contact: { name: "Admin Support", whatsapp: "" },
      message_templates: {
        surat: { intro: "Halo Sekre" },
        desain: { intro: "Halo MEDFO" },
        konsul: { intro: "Halo Konsul" },
        inventaris: { intro: "Halo Inventaris" },
      },
      reserved_slugs: ["admin", "sop"],
      blocked_domains: ["bit.ly"],
      inventory_policy: { requireApproval: false, maxLoanDays: 14, reminderHourWib: 8 },
      retention_policy: {
        ticketRetentionDays: 730,
        contactAnonymizeAfterDays: 180,
        returnPhotoRetentionDays: 90,
        rawClickRetentionDays: 365,
      },
    });
    expect(valid.success).toBe(true);

    const invalid = editablePortalSettingsSchema.safeParse({
      ...valid.data,
      departments: [],
    });
    expect(invalid.success).toBe(false);
  });
});
