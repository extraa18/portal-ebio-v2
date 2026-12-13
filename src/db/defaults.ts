import { z } from "zod";

/**
 * Typed schemas and default values for all dynamic `settings` rows.
 * Every list/contact/policy below can be edited in the Admin Panel without redeploying.
 */

export const optionItemSchema = z.object({
  value: z.string().min(1),
  label: z.string().min(1),
  active: z.boolean().default(true),
});

export const serviceContactSchema = z.object({
  name: z.string(),
  whatsapp: z.string(), // Digits only with country code e.g. 62812... (empty until configured)
  label: z.string(),
});

export const telegramChannelSchema = z.object({
  chatId: z.string(), // Supergroup ID e.g. -1001234567890
  threadId: z.number().int().positive().nullable(),
  enabled: z.boolean(),
});

export const retentionPolicySchema = z.object({
  ticketRetentionDays: z.number().int().min(30),
  contactAnonymizeAfterDays: z.number().int().min(7),
  returnPhotoRetentionDays: z.number().int().min(7),
  rawClickRetentionDays: z.number().int().min(30),
  dryRunOnly: z.boolean().default(true),
});

export const inventoryPolicySchema = z.object({
  requireApproval: z.boolean(),
  maxLoanDays: z.number().int().min(1).max(90),
  reminderHourWib: z.number().int().min(0).max(23),
});

export const SYSTEM_RESERVED_SLUGS = [
  "admin",
  "api",
  "auth",
  "dev",
  "sop",
  "surat",
  "desain",
  "konsul",
  "inventaris",
  "lacak",
  "lacak-tidak-ditemukan",
  "pendekkan",
  "privasi",
  "akses-ditolak",
  "opengraph-image",
  "icon",
  "login",
  "logout",
  "health",
  "status",
  "robots.txt",
  "sitemap.xml",
  "favicon.ico",
  "manifest.webmanifest",
] as const;

export interface DefaultSettingEntry {
  key: string;
  description: string;
  value: unknown;
}

export const DEFAULT_SETTINGS: readonly DefaultSettingEntry[] = [
  {
    key: "departments",
    description:
      "Daftar departemen E-BIO PENS yang muncul di form layanan (diambil dari sistem lama).",
    value: [
      { value: "BPH", label: "BPH", active: true },
      { value: "PENGMAS", label: "PENGMAS", active: true },
      { value: "HUMAS", label: "HUMAS", active: true },
      { value: "PSDM", label: "PSDM", active: true },
      { value: "KESMA", label: "KESMA", active: true },
      { value: "MEDFO", label: "MEDFO", active: true },
    ],
  },
  {
    key: "letter_types",
    description: "Jenis surat yang dapat diajukan ke Sekretaris E-BIO.",
    value: [
      { value: "Undangan", label: "Undangan", active: true },
      { value: "Peminjaman", label: "Peminjaman", active: true },
      { value: "Sertifikat", label: "Sertifikat", active: true },
      { value: "Pemberitahuan", label: "Pemberitahuan", active: true },
      { value: "Surat Izin", label: "Surat Izin", active: true },
      { value: "Pengantar Proposal", label: "Pengantar Proposal", active: true },
    ],
  },
  {
    key: "design_types",
    description: "Pilihan jenis desain untuk form Request Desain MEDFO.",
    value: [
      { value: "Feed Instagram", label: "Feed Instagram", active: true },
      { value: "Story Instagram", label: "Story Instagram", active: true },
      { value: "Poster / Pamflet", label: "Poster / Pamflet", active: true },
      { value: "Banner / Spanduk", label: "Banner / Spanduk", active: true },
      { value: "Sertifikat", label: "Sertifikat", active: true },
      { value: "Twibbon", label: "Twibbon", active: true },
      { value: "Virtual Background", label: "Virtual Background", active: true },
      { value: "Lainnya", label: "Lainnya", active: true },
    ],
  },
  {
    key: "publication_channels",
    description: "Platform publikasi untuk form Request Desain MEDFO.",
    value: [
      { value: "Instagram E-BIO", label: "Instagram E-BIO", active: true },
      { value: "WhatsApp", label: "WhatsApp", active: true },
      { value: "Portal / Website", label: "Portal / Website", active: true },
      { value: "Media Cetak", label: "Media Cetak", active: true },
      { value: "Lainnya", label: "Lainnya", active: true },
    ],
  },
  {
    key: "service_contacts",
    description: "Nomor WhatsApp Contact Person (CP) per layanan. Diisi lewat Admin Panel.",
    value: {
      surat: { name: "Sekretaris E-BIO", whatsapp: "", label: "CP Sekretaris" },
      desain: { name: "Departemen MEDFO", whatsapp: "", label: "CP Request Desain" },
      konsul: { name: "Departemen MEDFO", whatsapp: "", label: "CP Konsul Desain" },
      inventaris: { name: "PJ Inventaris E-BIO", whatsapp: "", label: "CP Inventaris" },
    },
  },
  {
    key: "support_contact",
    description: "Kontak bantuan teknis untuk tombol lapor kendala di portal.",
    value: {
      name: "Admin Support E-BIO",
      whatsapp: "",
      telegramChatId: "",
      telegramThreadId: null,
    },
  },
  {
    key: "telegram_routing",
    description:
      "ID grup Telegram CP dan ID topik (Topics) per layanan. Bisa satu grup dengan Topics atau dipisah per layanan.",
    value: {
      surat: { chatId: "", threadId: null, enabled: false },
      desain: { chatId: "", threadId: null, enabled: false },
      konsul: { chatId: "", threadId: null, enabled: false },
      inventaris: { chatId: "", threadId: null, enabled: false },
    },
  },
  {
    key: "inventory_policy",
    description:
      "Kebijakan peminjaman inventaris. Default tanpa approval (langsung Dipinjam) sesuai PRD Bagian 11.",
    value: {
      requireApproval: false,
      maxLoanDays: 14,
      reminderHourWib: 8,
    },
  },
  {
    key: "retention_policy",
    description:
      "Aturan retensi data otomatis (dalam hari) sesuai PRD Bagian 13: tiket 2 tahun, anonimisasi kontak 6 bulan setelah selesai, foto inventaris 3 bulan, klik mentah 12 bulan. Bawaan dryRunOnly=true agar cron hanya melapor sebelum diaktifkan eksplisit.",
    value: {
      ticketRetentionDays: 730,
      contactAnonymizeAfterDays: 180,
      returnPhotoRetentionDays: 90,
      rawClickRetentionDays: 365,
      dryRunOnly: true,
    },
  },
  {
    key: "reserved_slugs",
    description:
      "Daftar slug yang tidak boleh dipakai untuk shortlink karena dicadangkan untuk rute portal.",
    value: [...SYSTEM_RESERVED_SLUGS],
  },
  {
    key: "blocked_domains",
    description:
      "Daftar domain tujuan yang ditolak oleh URL Shortener untuk mencegah penyalahgunaan/phishing.",
    value: ["bit.ly", "tinyurl.com", "grabify.link", "iplogger.org", "shorturl.at"],
  },
  {
    key: "allowed_punycode_domains",
    description:
      "Daftar domain IDN/punycode (xn--) yang diizinkan secara eksplisit oleh URL Shortener. Default kosong untuk mencegah phishing homograph.",
    value: [],
  },
  {
    key: "message_templates",
    description:
      "Konfigurasi opsional catatan pembuka/penutup untuk pesan terformat WhatsApp dan Telegram per layanan.",
    value: {
      surat: { intro: "Halo Sekretaris E-BIO, berikut pengajuan surat baru:" },
      desain: { intro: "Halo MEDFO E-BIO, berikut permintaan desain baru:" },
      konsul: { intro: "Halo MEDFO E-BIO, berikut pengajuan konsultasi desain:" },
      inventaris: { intro: "Halo PJ Inventaris E-BIO, berikut transaksi inventaris baru:" },
    },
  },
] as const;

export const DEFAULT_TICKET_COUNTERS = [
  { service: "surat" as const, prefix: "SRT", lastNumber: 0 },
  { service: "desain" as const, prefix: "DSN", lastNumber: 0 },
  { service: "konsul" as const, prefix: "KSL", lastNumber: 0 },
  { service: "inventaris" as const, prefix: "INV", lastNumber: 0 },
] as const;
