import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, Palette, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdminPage } from "@/lib/auth/admin";

export const metadata: Metadata = {
  title: "Admin Panel",
  description: "Dashboard pengelolaan layanan operasional dan tautan Portal E-BIO PENS.",
};

const UPCOMING_MODULES = [
  {
    stage: "Tahap 7",
    title: "Daftar Tiket, Pengaturan Dinamis & Rekap",
    description:
      "Filter semua tiket SOP, ubah departemen/CP/retensi tanpa coding, ekspor CSV, dan kelola whitelist admin.",
  },
] as const;

export default async function AdminHomePage() {
  const { admin } = await requireAdminPage();

  return (
    <div className="space-y-8">
      <section className="border-border bg-surface rounded-2xl border p-6 shadow-[var(--shadow-card)]">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-2">
            <StatusBadge status="selesai" />
            <h1 className="font-heading text-navy-900 text-2xl font-extrabold sm:text-3xl">
              Halo, {admin.name}
            </h1>
            <p className="text-foreground-muted max-w-2xl text-sm leading-relaxed">
              Sesi Google Auth dan verifikasi whitelist tabel{" "}
              <code className="font-mono">admins</code> berjalan aktif. Anda masuk dengan peran{" "}
              <strong className="text-foreground">
                {admin.role === "admin" ? "Admin (Akses Penuh)" : "Operator / CP"}
              </strong>
              .
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/dev/styleguide">
              <Palette className="text-navy-700 size-4" aria-hidden="true" />
              <span>Buka Styleguide</span>
            </Link>
          </Button>
        </div>

        <div className="border-border text-foreground-muted mt-5 flex flex-wrap gap-3 border-t pt-4 text-xs">
          <span className="inline-flex items-center gap-1.5">
            <CheckCircle2 className="size-3.5 text-[var(--status-success-fg)]" aria-hidden="true" />
            Terverifikasi via <code className="font-mono">supabase.auth.getUser()</code>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="text-navy-700 size-3.5" aria-hidden="true" />
            Guard server aktif (<code className="font-mono">DEC-009</code>)
          </span>
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="font-heading text-navy-900 text-lg font-bold">
          Modul Admin Tahap Berikutnya
        </h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Card className="border-l-navy-700 border-l-4">
            <CardHeader>
              <span className="w-fit rounded-md border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--status-success-fg)]">
                Aktif · Tahap 2
              </span>
              <CardTitle className="pt-1 text-base">Dashboard Shortener &amp; Statistik</CardTitle>
              <CardDescription>
                Kelola tautan pendek, ubah URL tujuan, nonaktifkan, unduh QR Code E-BIO, dan lihat
                grafik klik harian.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm" variant="default">
                <Link href="/admin/shortener">Buka Kelola Shortener</Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="border-l-gold-400 border-l-4">
            <CardHeader>
              <span className="w-fit rounded-md border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--status-success-fg)]">
                Aktif · Tahap 4
              </span>
              <CardTitle className="pt-1 text-base">Bot &amp; Notifikasi Telegram</CardTitle>
              <CardDescription>
                Pasang webhook 1 klik, atur ID grup &amp; topik per layanan, kirim pesan uji, dan
                pantau antrean pengiriman.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm" variant="default">
                <Link href="/admin/telegram">Buka Pengaturan Telegram</Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="border-l-4 border-l-[var(--status-success-border)]">
            <CardHeader>
              <span className="w-fit rounded-md border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2 py-0.5 font-mono text-[11px] font-semibold text-[var(--status-success-fg)]">
                Aktif · Tahap 6
              </span>
              <CardTitle className="pt-1 text-base">Katalog &amp; Transaksi Inventaris</CardTitle>
              <CardDescription>
                Kelola stok barang, pantau pinjaman aktif &amp; terlambat, cek foto bukti privat,
                dan atur saklar approval.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="sm" variant="default">
                <Link href="/admin/inventaris">Buka Kelola Inventaris</Link>
              </Button>
            </CardContent>
          </Card>

          {UPCOMING_MODULES.map((item) => (
            <Card key={item.title}>
              <CardHeader>
                <span className="border-border bg-surface-subtle text-foreground-muted w-fit rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold">
                  {item.stage}
                </span>
                <CardTitle className="pt-1 text-base">{item.title}</CardTitle>
                <CardDescription>{item.description}</CardDescription>
              </CardHeader>
              <CardContent>
                <p className="text-navy-700 text-xs font-medium">
                  Skema database sudah siap — antarmuka akan aktif di {item.stage.toLowerCase()}.
                </p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>
    </div>
  );
}
