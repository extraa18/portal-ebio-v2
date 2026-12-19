import { describe, expect, it } from "vitest";
import { DESAIN_FORM_CONFIG } from "@/modules/forms/configs/desain";
import { KONSUL_FORM_CONFIG } from "@/modules/forms/configs/konsul";
import { SURAT_FORM_CONFIG } from "@/modules/forms/configs/surat";
import { formatInventoryWhatsAppMessage } from "@/modules/inventory/availability";
import { formatTelegramActorName } from "@/modules/telegram/formatter";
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
    expect(fullMessage).toContain("• *Link Referensi:* https://canva.com/design/demo");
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

function hasLoneSurrogate(str: string): boolean {
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < str.length ? str.charCodeAt(i + 1) : 0;
      if (next < 0xdc00 || next > 0xdfff) return true;
      i++;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

describe("NEW-11 — WhatsApp single-line markdown escape, newline normalization, and surrogate-safe truncation", () => {
  it("escapes WhatsApp markdown chars and replaces newlines with spaces on single-line fields without corrupting URLs", () => {
    const { fullMessage, compactMessage } = formatWhatsAppMessage({
      config: KONSUL_FORM_CONFIG,
      code: "KSL-0011",
      payload: {
        departemen: "HUMAS",
        namaKegiatan: "*Palsu*\n_Miring_ ~Coret~ `Kode`\r\nBaris2",
        temaKegiatan: "*Tema* _Uji_",
        tujuanKonsul: "Review draft feed.",
        linkDesain: "https://canva.com/design/demo_v2_test",
        namaPj: "*Admin* _Palsu_",
        kontakPj: "628111222333",
      },
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/KSL-0011-a1b2c3d4",
    });

    const kegiatanLine = fullMessage.split("\n").find((l) => l.includes("*Kegiatan:*")) ?? "";
    expect(kegiatanLine).toContain("\\*Palsu\\* \\_Miring\\_ \\~Coret\\~ \\`Kode\\` Baris2");
    expect(kegiatanLine).not.toContain("*Palsu*");
    expect(fullMessage).not.toContain("\n_Miring_");
    // URLs must keep underscores intact
    expect(fullMessage).toContain("• *Link Referensi:* https://canva.com/design/demo_v2_test");
    // Compact message also escapes single-line title
    expect(compactMessage).toContain("\\*Palsu\\* \\_Miring\\_ \\~Coret\\~ \\`Kode\\` Baris2");
    expect(compactMessage).not.toContain("*Palsu*");
  });

  it("escapes single-line fields and normalizes newlines in inventory WhatsApp messages", () => {
    const { fullMessage, compactMessage } = formatInventoryWhatsAppMessage({
      code: "INV-0011",
      department: "MEDFO",
      purpose: "*Pinjam* _Palsu_\nBarisBaru ~x~ `y`",
      borrowDate: "2026-12-20",
      dueDate: "2026-12-21",
      borrowerName: "*Budi*\n_PJ_",
      borrowerContact: "6281234567890",
      items: [{ itemId: 1, itemName: "Kamera *Sony* _A7_", qty: 1 }],
      requireApproval: false,
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/INV-0011-a1b2c3d4",
    });

    expect(fullMessage).toContain(
      "• *Keperluan:* \\*Pinjam\\* \\_Palsu\\_ BarisBaru \\~x\\~ \\`y\\`",
    );
    expect(fullMessage).toContain("• *PJ:* \\*Budi\\* \\_PJ\\_");
    expect(fullMessage).toContain("• Kamera \\*Sony\\* \\_A7\\_ (1x)");
    expect(compactMessage).toContain(
      "• *Keperluan:* \\*Pinjam\\* \\_Palsu\\_ BarisBaru \\~x\\~ \\`y\\`",
    );
  });

  it("never splits UTF-16 surrogate pairs when truncating long emoji strings", () => {
    // Place 4-byte emoji right at the truncation boundary (index 78-79 for maxLen=80 -> slice(0,79) splits surrogate!)
    const emojiName = `${"A".repeat(78)}🎉Z`;
    const actor = formatTelegramActorName({ id: 1, first_name: emojiName });
    expect(hasLoneSurrogate(actor)).toBe(false);
    expect(actor.length).toBeLessThanOrEqual(80);

    // Also place 4-byte emoji right at compact WA title truncation boundary (index 138-139 for maxLen=140)
    const longEmojiTitle = `${"B".repeat(138)}🎉TrailingTextForCompactTruncation`;
    const { compactMessage } = formatWhatsAppMessage({
      config: SURAT_FORM_CONFIG,
      code: "SRT-0099",
      payload: {
        ...SAMPLE_PAYLOAD,
        namaKegiatan: longEmojiTitle,
      },
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/SRT-0099-a1b2c3d4",
    });
    expect(hasLoneSurrogate(compactMessage)).toBe(false);
    const compactLine = compactMessage.split("\n").find((l) => l.includes("*Kegiatan:*")) ?? "";
    expect(compactLine.length).toBeLessThan(180);
  });
});
