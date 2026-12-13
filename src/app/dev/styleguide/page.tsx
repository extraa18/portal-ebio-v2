import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Copy, Download, ExternalLink, Search, Trash2 } from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState, ErrorAlert, LoadingCardSkeleton } from "@/components/ui/state-feedback";
import { StatusBadge, type BadgeStatusKey } from "@/components/ui/status-badge";
import { getAppHost } from "@/lib/app-url";
import { requireAdminPage } from "@/lib/auth/admin";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Design System & Styleguide · Internal",
  description:
    "Panduan tipografi, palet warna resmi E-BIO, skala ruang, komponen UI, dan badge status Portal E-BIO v2.",
  robots: { index: false, follow: false },
};

const COLOR_GROUPS = [
  {
    name: "E-BIO Navy (Primary — dari logo #104A7B)",
    swatches: [
      {
        token: "navy-50",
        hex: "#EDF4FA",
        usage: "Latar lembut aktif / badge diproses",
        darkText: true,
      },
      { token: "navy-100", hex: "#D4E4F3", usage: "Highlight sekunder / chip", darkText: true },
      { token: "navy-500", hex: "#1E649E", usage: "Hover / aksen interaktif", darkText: false },
      {
        token: "navy-700",
        hex: "#104A7B",
        usage: "Warna primer tombol & tautan (9.2:1)",
        darkText: false,
      },
      {
        token: "navy-900",
        hex: "#092A47",
        usage: "Jangkar gelap / panel / footer (14.6:1)",
        darkText: false,
      },
    ],
  },
  {
    name: "E-BIO Gold (Accent — dari logo #F2CA13)",
    swatches: [
      { token: "gold-50", hex: "#FEFCE8", usage: "Tint peringatan halus", darkText: true },
      { token: "gold-100", hex: "#FDF3B8", usage: "Highlight tag / catatan", darkText: true },
      {
        token: "gold-400",
        hex: "#F2CA13",
        usage: "Aksen pita & CTA gold (tinta #131313, 11.7:1)",
        darkText: true,
      },
      {
        token: "gold-600",
        hex: "#A17C00",
        usage: "Khusus border / ikon non-teks (3.89:1 di putih — jangan dipakai untuk teks normal)",
        darkText: true,
      },
      {
        token: "gold-800",
        hex: "#6B5200",
        usage: "Teks aksesibel di atas tint kuning (7.2:1) & putih (7.4:1)",
        darkText: false,
      },
    ],
  },
  {
    name: "Kertas Hangat & Tinta (Neutrals)",
    swatches: [
      { token: "background", hex: "#F8F7F4", usage: "Kanvas utama halaman", darkText: true },
      { token: "surface", hex: "#FFFFFF", usage: "Permukaan kartu & form", darkText: true },
      {
        token: "surface-subtle",
        hex: "#F1EFEA",
        usage: "Area sekunder & tabel header",
        darkText: true,
      },
      { token: "border", hex: "#DCD9D0", usage: "Garis struktur kartu", darkText: true },
      {
        token: "border-strong",
        hex: "#8C8980",
        usage: "Border input (>= 3:1 WCAG 1.4.11)",
        darkText: true,
      },
      {
        token: "foreground",
        hex: "#131313",
        usage: "Teks utama (wordmark E-BIO)",
        darkText: false,
      },
    ],
  },
  {
    name: "Semantik Ujung Pita Logo",
    swatches: [
      {
        token: "success-bg",
        hex: "#ECF8EA",
        usage: "Latar Selesai / Dikembalikan",
        darkText: true,
      },
      {
        token: "success-fg",
        hex: "#1D5E15",
        usage: "Teks hijau daun aksesibel di latar success-bg (7.2:1)",
        darkText: false,
      },
      { token: "danger-bg", hex: "#FDF0F3", usage: "Latar Ditolak / Terlambat", darkText: true },
      {
        token: "danger-fg",
        hex: "#9B1435",
        usage: "Teks merah crimson aksesibel (7.4:1)",
        darkText: false,
      },
      { token: "destructive", hex: "#CE1F49", usage: "Tombol aksi destruktif", darkText: false },
    ],
  },
] as const;

const TICKET_STATUSES: readonly BadgeStatusKey[] = [
  "baru",
  "diproses",
  "selesai",
  "ditolak",
  "dibatalkan",
];

const LOAN_STATUSES: readonly BadgeStatusKey[] = [
  "menunggu",
  "dipinjam",
  "dikembalikan",
  "terlambat",
];

export default async function StyleguidePage() {
  await requireAdminPage();
  const hostLabel = getAppHost();

  return (
    <PortalShell>
      <div className="mx-auto max-w-6xl space-y-14 px-4 py-10 sm:px-6 sm:py-14">
        {/* Header */}
        <header className="border-border max-w-3xl space-y-3 border-b pb-8">
          <div className="flex flex-wrap items-center gap-3">
            <div className="border-navy-200 bg-navy-50 text-navy-700 inline-flex items-center gap-2 rounded-md border px-2.5 py-1 font-mono text-xs font-semibold">
              /dev/styleguide · Khusus Pengurus
            </div>
            <Link
              href="/admin"
              className="text-navy-700 hover:text-navy-900 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>Kembali ke Admin Panel</span>
            </Link>
          </div>
          <h1 className="font-heading text-navy-900 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Design System Portal E-BIO v2
          </h1>
          <p className="text-foreground-muted text-base leading-relaxed">
            Sistem visual berbasis warna resmi logo E-BIO PENS di atas latar kertas hangat.
            Dirancang agar terbaca cepat di layar ponsel 360px, memenuhi kontras WCAG AA, dan bebas
            dari elemen dekoratif generik.
          </p>
        </header>

        {/* 1. Typography */}
        <section className="space-y-6">
          <div className="space-y-1">
            <h2 className="font-heading text-navy-900 text-2xl font-bold">1. Tipografi</h2>
            <p className="text-foreground-muted text-sm">
              Tiga peran huruf yang jelas: <strong>Bricolage Grotesque</strong> untuk judul yang
              berkarakter, <strong>Plus Jakarta Sans</strong> untuk teks UI Bahasa Indonesia yang
              nyaman dibaca, dan <strong>JetBrains Mono</strong> untuk kode tiket serta shortlink.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader>
                <span className="text-navy-700 font-mono text-xs font-semibold">HEADING</span>
                <CardTitle className="text-2xl">Bricolage Grotesque</CardTitle>
                <CardDescription>
                  Geometris hangat berkarakter editorial; menjaga portal terasa khas organisasi
                  politeknik teknik, bukan template korporat kaku.
                </CardDescription>
              </CardHeader>
              <CardContent className="border-border space-y-2 border-t pt-4">
                <p className="font-heading text-navy-900 text-2xl font-extrabold">
                  Layanan Cepat E-BIO
                </p>
                <p className="font-heading text-foreground text-lg font-bold">
                  Permintaan Surat &amp; Inventaris
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <span className="text-navy-700 font-mono text-xs font-semibold">BODY &amp; UI</span>
                <CardTitle className="font-sans text-2xl">Plus Jakarta Sans</CardTitle>
                <CardDescription>
                  Dirancang oleh studio tipografi Indonesia (Tokotype) dengan tinggi x-height lega
                  untuk keterbacaan di ponsel 360px.
                </CardDescription>
              </CardHeader>
              <CardContent className="border-border text-foreground space-y-2 border-t pt-4 text-sm leading-relaxed">
                <p>
                  Isi form sekali saja. Nomor tiket langsung terbuat dan ringkasan terformat siap
                  dikirim ke CP Sekretaris atau MEDFO.
                </p>
                <p className="text-foreground-muted text-xs">
                  Teks bantu 12px — kontras tetap terbaca jelas.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <span className="text-navy-700 font-mono text-xs font-semibold">MONOSPACE</span>
                <CardTitle className="font-mono text-xl">JetBrains Mono</CardTitle>
                <CardDescription>
                  Memisahkan data terstruktur (kode tiket, slug tautan, NRP) dari teks narasi agar
                  mudah dipindai dan disalin.
                </CardDescription>
              </CardHeader>
              <CardContent className="border-border space-y-2.5 border-t pt-4 font-mono text-sm">
                <div className="flex flex-wrap gap-2">
                  <span className="border-navy-200 bg-navy-50 text-navy-900 rounded-md border px-2 py-1 font-semibold">
                    SRT-0142
                  </span>
                  <span className="border-gold-400 bg-gold-50 text-gold-800 rounded-md border px-2 py-1 font-semibold">
                    DSN-0031
                  </span>
                  <span className="border-border bg-surface-subtle text-foreground rounded-md border px-2 py-1 font-semibold">
                    INV-0075
                  </span>
                </div>
                <p className="text-navy-700 text-xs">{hostLabel}/webinar-nasional</p>
              </CardContent>
            </Card>
          </div>
        </section>

        {/* 2. Colors */}
        <section className="space-y-6">
          <div className="space-y-1">
            <h2 className="font-heading text-navy-900 text-2xl font-bold">2. Skala Warna</h2>
            <p className="text-foreground-muted text-sm">
              Diturunkan langsung dari piksel warna logo resmi E-BIO PENS. Aturan kontras utama:
              jangan pernah memakai teks putih di atas kuning{" "}
              <code className="font-mono">#F2CA13</code>.
            </p>
          </div>

          <div className="space-y-6">
            {COLOR_GROUPS.map((group) => (
              <div key={group.name} className="space-y-2.5">
                <h3 className="text-foreground text-sm font-bold">{group.name}</h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {group.swatches.map((swatch) => (
                    <div
                      key={swatch.token}
                      className="border-border bg-surface overflow-hidden rounded-xl border shadow-[var(--shadow-card)]"
                    >
                      <div
                        className="flex h-16 items-end justify-between px-3 py-2 font-mono text-xs font-semibold"
                        style={{
                          backgroundColor: swatch.hex,
                          color: swatch.darkText ? "#131313" : "#FFFFFF",
                        }}
                      >
                        <span>{swatch.token}</span>
                        <span>{swatch.hex}</span>
                      </div>
                      <p className="text-foreground-muted p-2.5 text-xs leading-snug">
                        {swatch.usage}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Spacing, Radius & Elevation */}
        <section className="space-y-6">
          <div className="space-y-1">
            <h2 className="font-heading text-navy-900 text-2xl font-bold">
              3. Radius, Ruang &amp; Elevasi
            </h2>
            <p className="text-foreground-muted text-sm">
              Sudut membulat dibedakan berdasarkan peran komponen, dan batas visual diutamakan lewat
              garis tipis agar tetap tegas di layar ponsel maupun mode kontras tinggi.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="border-border bg-surface rounded-2xl border p-4">
              <div className="border-navy-200 bg-navy-50 text-navy-900 flex h-14 items-center justify-center rounded-md border font-mono text-xs font-semibold">
                6px · rounded-md
              </div>
              <p className="text-foreground-muted mt-3 text-xs">
                Tag kode tiket (`SRT-0142`), badge departemen, label monospaced.
              </p>
            </div>
            <div className="border-border bg-surface rounded-2xl border p-4">
              <div className="border-border-strong bg-surface text-foreground flex h-14 items-center justify-center rounded-[10px] border font-mono text-xs font-semibold">
                10px · rounded-[10px]
              </div>
              <p className="text-foreground-muted mt-3 text-xs">
                Tombol aksi, input form, dan menu item agar terasa presisi saat disentuh.
              </p>
            </div>
            <div className="border-border bg-surface rounded-2xl border p-4">
              <div className="border-border bg-surface-subtle text-foreground flex h-14 items-center justify-center rounded-2xl border font-mono text-xs font-semibold">
                16px · rounded-2xl
              </div>
              <p className="text-foreground-muted mt-3 text-xs">
                Kartu layanan, panel form wizard, dan wadah tabel.
              </p>
            </div>
            <div className="border-border bg-surface rounded-2xl border p-4">
              <div className="flex h-14 items-center justify-center rounded-full border border-[var(--status-success-border)] bg-[var(--status-success-bg)] font-mono text-xs font-semibold text-[var(--status-success-fg)]">
                full · rounded-full
              </div>
              <p className="text-foreground-muted mt-3 text-xs">
                Khusus pill status tiket &amp; inventaris.
              </p>
            </div>
          </div>
        </section>

        {/* 4. Buttons */}
        <section className="space-y-6">
          <div className="space-y-1">
            <h2 className="font-heading text-navy-900 text-2xl font-bold">4. Tombol</h2>
            <p className="text-foreground-muted text-sm">
              Tinggi minimal 40px–48px untuk kenyamanan jempol di layar 360px. Varian{" "}
              <code className="font-mono">gold</code> dipakai hemat untuk aksi sorotan utama.
            </p>
          </div>

          <Card>
            <CardContent className="space-y-5 pt-6">
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="default">
                  <span>Kirim Pengajuan</span>
                  <ArrowRight aria-hidden="true" />
                </Button>
                <Button variant="gold">
                  <span>Pendekkan Tautan</span>
                  <ArrowRight aria-hidden="true" />
                </Button>
                <Button variant="secondary">
                  <Copy aria-hidden="true" />
                  <span>Salin Pesan</span>
                </Button>
                <Button variant="outline">
                  <Download aria-hidden="true" />
                  <span>Unduh QR PNG</span>
                </Button>
                <Button variant="ghost">Batal</Button>
                <Button variant="destructive">
                  <Trash2 aria-hidden="true" />
                  <span>Batalkan Pinjaman</span>
                </Button>
                <Button variant="link">
                  <span>Buka Rekap</span>
                  <ExternalLink aria-hidden="true" />
                </Button>
              </div>

              <div className="border-border flex flex-wrap items-center gap-3 border-t pt-5">
                <Button size="sm">Kecil (sm)</Button>
                <Button size="default">Standar (default)</Button>
                <Button size="lg">Besar / Mobile CTA (lg)</Button>
                <Button size="icon" variant="outline" aria-label="Cari tiket">
                  <Search aria-hidden="true" />
                </Button>
                <Button disabled>Nonaktif</Button>
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 5. Inputs & Form States */}
        <section className="space-y-6">
          <div className="space-y-1">
            <h2 className="font-heading text-navy-900 text-2xl font-bold">5. Input &amp; Form</h2>
            <p className="text-foreground-muted text-sm">
              Label selalu eksplisit terhubung lewat <code className="font-mono">for/id</code>, teks
              bantu ditempatkan rapi, dan border kontrol memenuhi kontras minimal 3:1.
            </p>
          </div>

          <Card>
            <CardContent className="grid gap-5 pt-6 md:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="sg-kegiatan" required>
                  Nama Kegiatan
                </Label>
                <p id="sg-kegiatan-hint" className="text-foreground-muted text-xs">
                  Tulis nama resmi kegiatan sesuai proposal atau jadwal proker.
                </p>
                <Input
                  id="sg-kegiatan"
                  aria-describedby="sg-kegiatan-hint"
                  placeholder="Misal: Seminar Nasional Beasiswa PENS"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sg-slug">Alias Shortlink (Opsional)</Label>
                <p id="sg-slug-hint" className="text-foreground-muted text-xs">
                  Hanya huruf kecil, angka, dan tanda hubung.
                </p>
                <Input
                  id="sg-slug"
                  aria-describedby="sg-slug-hint"
                  className="font-mono"
                  defaultValue="oprec-ebio-2026"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sg-error" required>
                  Nomor WhatsApp Penanggung Jawab
                </Label>
                <Input
                  id="sg-error"
                  aria-invalid="true"
                  aria-describedby="sg-error-msg"
                  defaultValue="0812-abc"
                />
                <p id="sg-error-msg" className="text-xs font-medium text-[var(--status-danger-fg)]">
                  Format nomor belum valid. Gunakan awalan 08 atau 62 tanpa huruf.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="sg-disabled">Kode Tiket (Otomatis)</Label>
                <Input id="sg-disabled" disabled className="font-mono" value="SRT-0142" readOnly />
              </div>
            </CardContent>
          </Card>
        </section>

        {/* 6. Status Badges */}
        <section className="space-y-6">
          <div className="space-y-1">
            <h2 className="font-heading text-navy-900 text-2xl font-bold">
              6. Badge Status Tiket &amp; Inventaris
            </h2>
            <p className="text-foreground-muted text-sm">
              Setiap status memadukan ikon yang berbeda, garis tepi, dan label teks agar tetap jelas
              bagi pengguna buta warna maupun mode kontras tinggi.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Status Tiket Layanan</CardTitle>
                <CardDescription>
                  Dipakai di pelacakan publik <code className="font-mono">/lacak/[kode]</code> dan
                  Admin Panel.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2.5">
                {TICKET_STATUSES.map((status) => (
                  <StatusBadge key={status} status={status} />
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">Status Transaksi Inventaris</CardTitle>
                <CardDescription>
                  Status Terlambat dihitung otomatis bila melewati tanggal kembali.
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2.5">
                {LOAN_STATUSES.map((status) => (
                  <StatusBadge key={status} status={status} />
                ))}
              </CardContent>
            </Card>
          </div>
        </section>

        {/* 7. Cards & System States */}
        <section className="space-y-6">
          <div className="space-y-1">
            <h2 className="font-heading text-navy-900 text-2xl font-bold">
              7. Kartu &amp; State Antarmuka
            </h2>
            <p className="text-foreground-muted text-sm">
              Contoh kartu layanan, loading state, empty state, dan error state dalam Bahasa
              Indonesia yang ramah.
            </p>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <span className="border-navy-200 bg-navy-50 text-navy-800 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold">
                    SRT-0142
                  </span>
                  <StatusBadge status="diproses" />
                </div>
                <CardTitle className="pt-1">Surat Peminjaman Auditorium Pascasarjana</CardTitle>
                <CardDescription>Departemen PSDM · Deadline 18 Des 2026</CardDescription>
              </CardHeader>
              <CardFooter>
                <span className="text-foreground-muted text-xs">Ditangani oleh Sekretaris</span>
                <Button asChild size="sm" variant="outline">
                  <Link href="/">Lihat Detail</Link>
                </Button>
              </CardFooter>
            </Card>

            <LoadingCardSkeleton rows={3} />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <EmptyState
              title="Belum ada barang yang sedang dipinjam"
              description="Semua perlengkapan inventaris E-BIO saat ini berada di sekretariat dan siap diajukan untuk kebutuhan proker."
              action={
                <Button variant="default" size="sm">
                  Lihat Katalog Barang
                </Button>
              }
            />

            <div className="flex flex-col justify-center">
              <ErrorAlert
                title="Kode tiket tidak ditemukan"
                message="Periksa kembali penulisan kode seperti SRT-0142 atau INV-0075. Jika baru saja mengajukan, tunggu beberapa detik lalu coba lagi."
                action={
                  <Button variant="outline" size="sm">
                    Coba Lagi
                  </Button>
                }
              />
            </div>
          </div>
        </section>
      </div>
    </PortalShell>
  );
}
