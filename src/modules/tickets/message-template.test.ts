import { describe, expect, it } from "vitest";
import { DESAIN_FORM_CONFIG } from "@/modules/forms/configs/desain";
import { KONSUL_FORM_CONFIG } from "@/modules/forms/configs/konsul";
import { SURAT_FORM_CONFIG } from "@/modules/forms/configs/surat";
import {
  MAX_WA_ENCODED_TEXT_LENGTH,
  buildWhatsAppLink,
  formatHumanDateId,
  formatWhatsAppMessage,
} from "./message-template";

const SAMPLE_PAYLOAD: Record<string, unknown> = {
  departemen: "MEDFO",
  jenisSurat: "Undangan",
  namaKegiatan: "Seminar Nasional Beasiswa PENS",
  ditujukanUntuk: "Wakil Direktur Bidang Kemahasiswaan PENS",
  tanggalAcara: "2026-12-20",
  tempat: "Auditorium Gedung Pascasarjana",
  tanpaJamKhusus: false,
  jamMulai: "08:30",
  jamSelesai: "12:00",
  deadlineSurat: "2026-12-19",
  namaPj: "Rina Kartika",
  nrpPj: "2122600001",
  kontakPj: "6281234567890",
  namaKetupel: "Dimas Pratama",
  nrpKetupel: "2122600042",
  keteranganTambahan: "Mohon dikirim dalam format PDF dan DOCX.",
};

describe("formatHumanDateId", () => {
  it("formats ISO dates into readable Indonesian weekday, day, short month, and year", () => {
    expect(formatHumanDateId("2026-12-19")).toBe("Sab, 19 Des 2026");
    expect(formatHumanDateId("2026-12-20")).toBe("Min, 20 Des 2026");
    expect(formatHumanDateId("2026-08-17")).toBe("Sen, 17 Agu 2026");
  });

  it("returns original input safely if date is malformed", () => {
    expect(formatHumanDateId("invalid-date")).toBe("invalid-date");
    expect(formatHumanDateId("2026-02-31")).toBe("2026-02-31");
  });
});

describe("formatWhatsAppMessage", () => {
  it("generates fixed-order sections with bold labels, WIB time range, and tracking URL", () => {
    const { fullMessage, compactMessage } = formatWhatsAppMessage({
      config: SURAT_FORM_CONFIG,
      code: "SRT-0001",
      payload: SAMPLE_PAYLOAD,
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/SRT-0001",
      intro: "Halo Sekretaris E-BIO, ada pengajuan surat baru:",
    });

    expect(fullMessage).toContain("*[SRT-0001] PERMINTAAN SURAT*");
    expect(fullMessage).toContain("*Detail Pengajuan*");
    expect(fullMessage).toContain("• *Departemen:* MEDFO");
    expect(fullMessage).toContain("• *Jenis Surat:* Undangan");
    expect(fullMessage).toContain("*Jadwal & Lokasi*");
    expect(fullMessage).toContain("• *Tanggal Acara:* Min, 20 Des 2026");
    expect(fullMessage).toContain("• *Waktu:* 08.30 – 12.00 WIB");
    expect(fullMessage).toContain("• *Deadline Surat:* Sab, 19 Des 2026");
    expect(fullMessage).toContain("*Penanggung Jawab*");
    expect(fullMessage).toContain("• *WA PJ:* 081234567890");
    expect(fullMessage).toContain("*Catatan*");
    expect(fullMessage).toContain(
      "*Lacak status:* https://portal-ebio-v2.vercel.app/lacak/SRT-0001",
    );
    // Ensure zero 4-byte emojis that get corrupted by WhatsApp Desktop wa.me redirect
    expect(/[\uD800-\uDFFF]/.test(fullMessage)).toBe(false);
    expect(/[\uD800-\uDFFF]/.test(compactMessage)).toBe(false);

    // Ensure deterministic section order
    expect(fullMessage.indexOf("Detail Pengajuan")).toBeLessThan(
      fullMessage.indexOf("Jadwal & Lokasi"),
    );
    expect(fullMessage.indexOf("Jadwal & Lokasi")).toBeLessThan(
      fullMessage.indexOf("Penanggung Jawab"),
    );
    expect(fullMessage.indexOf("Penanggung Jawab")).toBeLessThan(fullMessage.indexOf("Catatan"));

    expect(compactMessage).toContain("*[SRT-0001] PERMINTAAN SURAT*");
    expect(compactMessage).toContain("https://portal-ebio-v2.vercel.app/lacak/SRT-0001");
  });

  it("renders 'Tidak memerlukan jam khusus' when tanpaJamKhusus is true", () => {
    const { fullMessage } = formatWhatsAppMessage({
      config: SURAT_FORM_CONFIG,
      code: "SRT-0002",
      payload: { ...SAMPLE_PAYLOAD, tanpaJamKhusus: true, jamMulai: "", jamSelesai: "" },
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/SRT-0002",
    });

    expect(fullMessage).toContain("• *Waktu:* Tidak memerlukan jam khusus");
  });

  it("formats Request Desain (DSN) with multi-tiles, numbered reference links, and zero 4-byte emojis", () => {
    const { fullMessage, compactMessage } = formatWhatsAppMessage({
      config: DESAIN_FORM_CONFIG,
      code: "DSN-0001",
      payload: {
        departemen: "PSDM",
        namaKegiatan: "Open Recruitment E-BIO 2026",
        temaKegiatan: "Bertumbuh Bersama",
        taglineKegiatan: "#LangkahNyataEBIO",
        tujuanKegiatan: "Mengajak mahasiswa baru bergabung.",
        jenisDesain: ["Feed Instagram", "Poster / Pamflet"],
        dipublikasiDi: ["Instagram E-BIO", "WhatsApp"],
        tanggalPublikasi: "2026-12-23",
        referensiDesain: ["https://drive.google.com/a", "https://pinterest.com/b"],
        caption: "Yuk daftar sekarang!",
        namaPj: "Rina Kartika",
        nrpPj: "2122600001",
        kontakPj: "6281234567890",
        namaKetupel: "Dimas Pratama",
        nrpKetupel: "2122600042",
      },
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/DSN-0001",
      intro: "Halo Departemen MEDFO, ada request desain baru:",
    });

    expect(fullMessage).toContain("*[DSN-0001] REQUEST DESAIN*");
    expect(fullMessage).toContain("• *Jenis Desain:* Feed Instagram, Poster / Pamflet");
    expect(fullMessage).toContain("1. https://drive.google.com/a");
    expect(fullMessage).toContain("2. https://pinterest.com/b");
    expect(fullMessage).toContain("• *Tanggal Publikasi:* Rab, 23 Des 2026");
    expect(/[\uD800-\uDFFF]/.test(fullMessage)).toBe(false);
    expect(/[\uD800-\uDFFF]/.test(compactMessage)).toBe(false);
  });

  it("formats Konsul Desain (KSL) cleanly without 4-byte emojis", () => {
    const { fullMessage } = formatWhatsAppMessage({
      config: KONSUL_FORM_CONFIG,
      code: "KSL-0003",
      payload: {
        departemen: "HUMAS",
        namaKegiatan: "Company Visit 2026",
        temaKegiatan: "Profesional & Modern",
        tujuanKonsul: "Review draft feed Instagram.",
        linkDesain: "https://canva.com/design/demo",
        namaPj: "Bagas",
        kontakPj: "628111222333",
      },
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/KSL-0003",
    });

    expect(fullMessage).toContain("*[KSL-0003] KONSUL DESAIN*");
    expect(fullMessage).toContain("• *Link Draft:* https://canva.com/design/demo");
    expect(fullMessage).toContain("• *WA Pengaju:* 08111222333");
    expect(/[\uD800-\uDFFF]/.test(fullMessage)).toBe(false);
  });
});

describe("buildWhatsAppLink", () => {
  it("uses full message and normalized 628 CP number when under URL length cap", () => {
    const { fullMessage, compactMessage } = formatWhatsAppMessage({
      config: SURAT_FORM_CONFIG,
      code: "SRT-0001",
      payload: SAMPLE_PAYLOAD,
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/SRT-0001",
    });

    const link = buildWhatsAppLink({
      cpWhatsapp: "0812-3456-7890",
      fullMessage,
      compactMessage,
    });

    expect(link.hasCpNumber).toBe(true);
    expect(link.wasCompacted).toBe(false);
    expect(link.waUrl.startsWith("https://wa.me/6281234567890?text=")).toBe(true);
    expect(link.waMessage).toBe(fullMessage);
  });

  it("falls back to compact message when encoded text exceeds MAX_WA_ENCODED_TEXT_LENGTH", () => {
    const longText = "A".repeat(MAX_WA_ENCODED_TEXT_LENGTH + 200);
    const compactText = "Ringkasan singkat tiket SRT-0009";

    const link = buildWhatsAppLink({
      cpWhatsapp: "6281234567890",
      fullMessage: longText,
      compactMessage: compactText,
    });

    expect(link.wasCompacted).toBe(true);
    expect(link.waMessage).toBe(compactText);
    expect(link.fullMessage).toBe(longText);
    expect(link.waUrl).toContain(encodeURIComponent(compactText));
  });

  it("falls back cleanly to wa.me contact picker when CP WhatsApp is empty", () => {
    const link = buildWhatsAppLink({
      cpWhatsapp: "",
      fullMessage: "Halo Sekretaris",
      compactMessage: "Halo",
    });

    expect(link.hasCpNumber).toBe(false);
    expect(link.waUrl).toBe(`https://wa.me/?text=${encodeURIComponent("Halo Sekretaris")}`);
  });
});
