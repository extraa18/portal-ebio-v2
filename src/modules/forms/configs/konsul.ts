import type { ServiceFormConfig } from "../types";

/**
 * Configuration-driven definition for Konsul Desain (Departemen MEDFO).
 * Covers all data from legacy `sopebio.rf.gd?p=medfo-konsul` (RINGKASAN.md 2.4)
 * in a fast 2-step flow (< 1 minute) with optional Drive/Figma draft link and
 * remembered requester contact tagged strictly as PII.
 */
export const KONSUL_FORM_CONFIG: ServiceFormConfig = {
  service: "konsul",
  slug: "konsul",
  prefix: "KSL",
  title: "Konsul Desain",
  unit: "Departemen MEDFO",
  subtitle:
    "Butuh masukan arah visual, kombinasi warna, atau review draft sebelum naik tayang? Isi ringkasan singkat ini — selesai kurang dari 1 menit.",
  submitLabel: "Mulai Konsul Desain",
  titleField: "namaKegiatan",
  departmentField: "departemen",
  requesterNameField: "namaPj",
  requesterContactField: "kontakPj",
  steps: [
    {
      title: "Topik & Draft Konsultasi",
      description: "Ceritakan singkat kegiatan dan bagian visual yang ingin didiskusikan.",
    },
    {
      title: "Kontak Pengaju",
      description: "Supaya tim MEDFO bisa langsung menghubungi balik untuk sesi diskusi.",
    },
  ],
  fields: [
    // Step 0: Topik & Draft Konsultasi
    {
      name: "departemen",
      label: "Departemen Pengaju",
      type: "radio-tiles",
      step: 0,
      required: true,
      dynamicOptionsKey: "departments",
      rememberKey: "department",
      colSpan: 2,
      messageSection: "Detail Konsultasi",
      messageLabel: "Departemen",
      publicSummary: true,
    },
    {
      name: "namaKegiatan",
      label: "Nama Kegiatan",
      type: "text",
      step: 0,
      required: true,
      placeholder: "Contoh: E-BIO Mengajar 2026",
      maxLength: 150,
      colSpan: 1,
      messageSection: "Detail Konsultasi",
      messageLabel: "Kegiatan",
    },
    {
      name: "temaKegiatan",
      label: "Tema Kegiatan",
      type: "text",
      step: 0,
      required: true,
      placeholder: "Contoh: Ceria, Edukatif, dan Ramah Anak",
      maxLength: 150,
      colSpan: 1,
      messageSection: "Detail Konsultasi",
      messageLabel: "Tema",
      publicSummary: true,
    },
    {
      name: "tujuanKonsul",
      label: "Topik / Tujuan Konsultasi",
      type: "textarea",
      step: 0,
      required: true,
      placeholder:
        "Contoh: Ingin konsultasi palet warna poster utama dan tata letak feed pengumuman sebelum masuk tahap desain final...",
      maxLength: 600,
      colSpan: 2,
      messageSection: "Detail Konsultasi",
      messageLabel: "Tujuan Konsul",
    },
    {
      name: "linkDesain",
      label: "Link Drive / Draft Desain (Opsional)",
      type: "url",
      step: 0,
      required: false,
      placeholder: "https://drive.google.com/... atau https://canva.com/...",
      hint: "Pastikan izin akses tautan sudah disetel ke siapa saja yang memiliki link.",
      maxLength: 500,
      colSpan: 2,
      messageSection: "Detail Konsultasi",
      messageLabel: "Link Draft",
    },

    // Step 1: Kontak Pengaju (PII, auto-prefilled from browser profile)
    {
      name: "namaPj",
      label: "Nama Pengaju / PJ",
      type: "text",
      step: 1,
      required: true,
      placeholder: "Contoh: Rina Kartika",
      autoComplete: "name",
      isPii: true,
      rememberKey: "pjName",
      maxLength: 100,
      colSpan: 1,
      messageSection: "Kontak Pengaju",
      messageLabel: "Nama Pengaju",
    },
    {
      name: "kontakPj",
      label: "Nomor WhatsApp",
      type: "tel",
      step: 1,
      required: true,
      placeholder: "Contoh: 081234567890",
      hint: "Hanya terlihat oleh tim MEDFO untuk membalas konsultasi — tidak tampil di pelacakan publik.",
      autoComplete: "tel",
      isPii: true,
      rememberKey: "pjWhatsapp",
      maxLength: 20,
      colSpan: 1,
      messageSection: "Kontak Pengaju",
      messageLabel: "WA Pengaju",
    },
  ],
};
