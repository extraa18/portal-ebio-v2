"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import {
  ArrowRight,
  Box,
  FileText,
  Link2,
  MessageSquare,
  Palette,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import { QuickTrackBar } from "@/components/home/quick-track-bar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ServiceCardData {
  prefix: string;
  unit: string;
  title: string;
  description: string;
  prepare: string;
  stageLabel: string;
  href?: string;
  ctaLabel?: string;
  spanClass: string;
  accentBarClass: string;
  iconBgClass: string;
  icon: "surat" | "desain" | "konsul" | "inventaris";
}

const SERVICES: readonly ServiceCardData[] = [
  {
    prefix: "SRT",
    unit: "Sekretaris E-BIO",
    title: "Permintaan Surat",
    description:
      "Ajukan surat undangan, peminjaman tempat, sertifikat, pemberitahuan, izin kegiatan, atau pengantar proposal tanpa perlu menyalin format chat manual.",
    prepare: "Siapkan tujuan surat, jadwal acara, NRP PJ/Ketupel, dan batas tanggal surat.",
    stageLabel: "Aktif",
    href: "/sop/surat",
    ctaLabel: "Ajukan Surat",
    spanClass: "md:col-span-7",
    accentBarClass: "border-l-navy-700",
    iconBgClass: "bg-navy-50 text-navy-700 border-navy-200",
    icon: "surat",
  },
  {
    prefix: "DSN",
    unit: "Departemen MEDFO",
    title: "Request Desain",
    description:
      "Kirim brief desain feed, story, poster, atau sertifikat lengkap dengan target tanggal tayang, tautan referensi, dan caption.",
    prepare: "Ajukan minimal 3 hari kerja sebelum tanggal publikasi.",
    stageLabel: "Aktif",
    href: "/sop/desain",
    ctaLabel: "Request Desain",
    spanClass: "md:col-span-5",
    accentBarClass: "border-l-gold-400",
    iconBgClass: "bg-gold-50 text-gold-800 border-gold-400/60",
    icon: "desain",
  },
  {
    prefix: "KSL",
    unit: "Departemen MEDFO",
    title: "Konsul Desain",
    description:
      "Butuh masukan konsep visual, warna, atau review draft sebelum naik tayang? Isi ringkasan singkat dan lampirkan tautan Drive bila sudah ada.",
    prepare: "Cukup 2 langkah ringkas — kurang dari 1 menit.",
    stageLabel: "Aktif",
    href: "/sop/konsul",
    ctaLabel: "Mulai Konsul",
    spanClass: "md:col-span-5",
    accentBarClass: "border-l-foreground",
    iconBgClass: "bg-surface-subtle text-foreground border-border",
    icon: "konsul",
  },
  {
    prefix: "INV",
    unit: "PJ Inventaris E-BIO",
    title: "Inventaris E-BIO",
    description:
      "Cek ketersediaan perlengkapan organisasi di katalog, ajukan peminjaman beberapa barang sekaligus sesuai tanggal proker, lalu konfirmasi pengembalian dengan foto bukti.",
    prepare: "Stok dicek otomatis per rentang tanggal agar tidak bentrok antar panitia.",
    stageLabel: "Aktif",
    href: "/sop/inventaris",
    ctaLabel: "Buka Inventaris",
    spanClass: "md:col-span-7",
    accentBarClass: "border-l-[var(--status-success-border)]",
    iconBgClass:
      "bg-[var(--status-success-bg)] text-[var(--status-success-fg)] border-[var(--status-success-border)]",
    icon: "inventaris",
  },
];

const WORKFLOW_STEPS = [
  {
    number: "01",
    title: "Isi form sekali dari HP",
    detail:
      "Form bertahap otomatis menyimpan draft di browser serta mengingat departemen dan identitas PJ terakhir agar pengajuan berikutnya selesai di bawah 2 menit.",
  },
  {
    number: "02",
    title: "Tercatat & langsung masuk ke CP",
    detail:
      "Begitu dikirim, sistem menerbitkan kode tiket, mengirim ringkasan terformat ke topik Telegram CP terkait, serta menyiapkan tombol WhatsApp jika perlu koordinasi cepat.",
  },
  {
    number: "03",
    title: "Pantau status tanpa tanya berulang",
    detail:
      "Buka tautan pelacakan dengan kode tiket kapan saja untuk memastikan apakah pengajuan masih baru, sedang diproses oleh pengurus, atau sudah selesai.",
  },
] as const;

function ServiceIcon({ type }: { type: ServiceCardData["icon"] }) {
  switch (type) {
    case "surat":
      return <FileText className="size-5" aria-hidden="true" />;
    case "desain":
      return <Palette className="size-5" aria-hidden="true" />;
    case "konsul":
      return <MessageSquare className="size-5" aria-hidden="true" />;
    case "inventaris":
      return <Box className="size-5" aria-hidden="true" />;
  }
}

export function LandingHub() {
  return (
    <div className="space-y-16 pb-16 sm:space-y-20 sm:pb-24">
      {/* =====================================================================
          Band 1: Editorial Utility Hero (12-col Asymmetric — Arah A DEC-011)
         ===================================================================== */}
      <section className="border-border bg-surface border-b">
        <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-12 lg:items-start lg:gap-10 lg:py-16">
          {/* Left 7 cols: Specific headline + direct ticket tracker */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: "easeOut" }}
            className="space-y-6 lg:col-span-7"
          >
            <div className="space-y-3.5">
              <h1 className="font-heading text-navy-900 text-3xl leading-[1.1] font-extrabold tracking-tight sm:text-5xl">
                Urus surat, desain, inventaris, dan shortlink dari satu meja.
              </h1>
              <p className="text-foreground-muted max-w-xl text-base leading-relaxed">
                Pengurus departemen dan panitia kegiatan cukup mengisi form sekali dari HP. Setiap
                pengajuan tersimpan sebagai tiket bernomor, terkirim rapi ke grup CP, dan statusnya
                bisa dicek kapan saja.
              </p>
            </div>

            {/* Direct Utility: Track Ticket Right Inside Hero */}
            <div
              id="lacak"
              className="border-border bg-background scroll-mt-24 rounded-2xl border p-4 sm:p-5"
            >
              <QuickTrackBar />
            </div>

            <div className="text-foreground-muted flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-medium">
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="text-navy-700 size-4" aria-hidden="true" />
                Tanpa perlu membuat akun untuk peminta
              </span>
              <span aria-hidden="true" className="text-border hidden sm:inline">
                |
              </span>
              <span>Kontak pribadi tidak pernah tampil di pelacakan publik</span>
            </div>
          </motion.div>

          {/* Right 5 cols: Deep Navy + Gold Anchor Utility Card (Shortener) */}
          <motion.aside
            id="shortener"
            aria-label="Pemendek Tautan E-BIO"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, delay: 0.06, ease: "easeOut" }}
            className="border-navy-900 bg-navy-900 scroll-mt-24 overflow-hidden rounded-2xl border text-white shadow-[var(--shadow-lift)] lg:col-span-5"
          >
            <div className="bg-gold-400 h-1.5 w-full" aria-hidden="true" />
            <div className="space-y-5 p-5 sm:p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="text-gold-400 flex size-10 items-center justify-center rounded-[10px] bg-white/10">
                    <Link2 className="size-5" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-gold-400 font-mono text-[11px] font-semibold tracking-wider uppercase">
                      URL Shortener
                    </p>
                    <h2 className="font-heading text-xl font-bold text-white">Pendekkan Tautan</h2>
                  </div>
                </div>
                <span className="border-gold-400/50 bg-gold-400/15 text-gold-400 shrink-0 rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap">
                  Aktif
                </span>
              </div>

              <p className="text-navy-100/90 text-sm leading-relaxed">
                Ubah tautan pendaftaran atau dokumen panjang menjadi alamat ringkas langsung di akar
                domain E-BIO, lengkap dengan QR code PNG &amp; SVG untuk poster.
              </p>

              {/* Concrete Example Preview (Not dummy John Doe) */}
              <div className="space-y-2.5 rounded-xl border border-white/15 bg-white/[0.06] p-3.5">
                <div className="text-navy-200 flex items-center justify-between gap-2 text-xs">
                  <span>Contoh hasil tautan</span>
                  <QrCode className="text-gold-400 size-4" aria-hidden="true" />
                </div>
                <p className="text-gold-400 truncate font-mono text-sm font-semibold">
                  ebio.my.id/webinar-beasiswa
                </p>
                <p className="text-navy-100/80 text-xs">
                  Cek ketersediaan alias real-time · Statistik klik harian · Tautan tetap aktif
                  permanen untuk publikasi cetak.
                </p>
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button asChild variant="gold" size="lg" className="flex-1">
                  <Link href="/pendekkan">
                    <span>Buat Tautan Pendek</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="ghost"
                  size="lg"
                  className="border border-white/20 text-white hover:bg-white/10 hover:text-white"
                >
                  <Link href="#layanan">Layanan SOP</Link>
                </Button>
              </div>
            </div>
          </motion.aside>
        </div>
      </section>

      {/* =====================================================================
          Band 2: Layanan SOP — Asymmetric 2-Row Bento (7+5, 5+7)
         ===================================================================== */}
      <section id="layanan" className="mx-auto max-w-6xl scroll-mt-24 space-y-6 px-4 sm:px-6">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <p className="text-navy-700 font-mono text-xs font-semibold tracking-wider uppercase">
              Layanan Operasional SOP
            </p>
            <h2 className="font-heading text-navy-900 text-2xl font-extrabold sm:text-3xl">
              Pilih layanan yang dibutuhkan panitia
            </h2>
          </div>
          <p className="text-foreground-muted max-w-sm text-sm">
            Keempat layanan berikut menggantikan formulir lama di{" "}
            <span className="text-foreground font-mono text-xs">sopebio.rf.gd</span> dengan arsip
            tiket terpusat.
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-12">
          {SERVICES.map((service, idx) => (
            <motion.article
              key={service.prefix}
              initial={{ opacity: 0.92, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.04 + idx * 0.04, ease: "easeOut" }}
              className={cn(
                "group border-border bg-surface flex flex-col justify-between rounded-2xl border border-l-4 p-5 shadow-[var(--shadow-card)] transition-shadow hover:shadow-[var(--shadow-lift)] sm:p-6",
                service.spanClass,
                service.accentBarClass,
              )}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "flex size-10 shrink-0 items-center justify-center rounded-[10px] border",
                        service.iconBgClass,
                      )}
                    >
                      <ServiceIcon type={service.icon} />
                    </span>
                    <div>
                      <p className="text-foreground-muted text-xs font-semibold">{service.unit}</p>
                      <h3 className="font-heading text-navy-900 text-xl font-bold">
                        {service.title}
                      </h3>
                    </div>
                  </div>
                  <span className="border-border bg-surface-subtle text-navy-900 shrink-0 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold">
                    {service.prefix}
                  </span>
                </div>

                <p className="text-foreground-muted text-sm leading-relaxed">
                  {service.description}
                </p>
              </div>

              <div className="border-border mt-5 space-y-3 border-t pt-4">
                <p className="text-foreground text-xs leading-relaxed">
                  <span className="text-navy-900 font-semibold">Catatan: </span>
                  {service.prepare}
                </p>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  {service.href ? (
                    <>
                      <span className="rounded-full border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--status-success-fg)]">
                        {service.stageLabel}
                      </span>
                      <Button asChild variant="default" size="sm">
                        <Link href={service.href}>
                          <span>{service.ctaLabel ?? "Buka Layanan"}</span>
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                    </>
                  ) : (
                    <>
                      <span className="border-border bg-surface-subtle text-foreground-muted rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold">
                        {service.stageLabel}
                      </span>
                      <span className="text-navy-700 inline-flex items-center gap-1 text-xs font-semibold">
                        <span>Rancangan skema siap</span>
                      </span>
                    </>
                  )}
                </div>
              </div>
            </motion.article>
          ))}
        </div>
      </section>

      {/* =====================================================================
          Band 3: Editorial 3-Step Index (Numbered Rules — Not 3 Identical Icon Cards)
         ===================================================================== */}
      <section className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="border-border bg-surface rounded-2xl border p-6 sm:p-8">
          <div className="border-border mb-6 flex flex-col gap-2 border-b pb-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-navy-700 font-mono text-xs font-semibold tracking-wider uppercase">
                Cara Kerja Portal
              </p>
              <h2 className="font-heading text-navy-900 mt-1 text-2xl font-extrabold">
                Satu kali kirim, tidak hilang di tumpukan chat
              </h2>
            </div>
            <p className="text-foreground-muted text-xs font-medium">
              Departemen, jenis surat, CP, dan katalog dikelola pengurus lewat Admin Panel.
            </p>
          </div>

          <ol className="divide-border grid gap-6 divide-y md:grid-cols-3 md:divide-x md:divide-y-0">
            {WORKFLOW_STEPS.map((step, index) => (
              <li
                key={step.number}
                className={cn("space-y-2.5", index > 0 ? "pt-6 md:pt-0 md:pl-6" : "")}
              >
                <span className="text-navy-700 block font-mono text-2xl font-semibold">
                  {step.number}
                </span>
                <h3 className="font-heading text-navy-900 text-base font-bold">{step.title}</h3>
                <p className="text-foreground-muted text-sm leading-relaxed">{step.detail}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </div>
  );
}
