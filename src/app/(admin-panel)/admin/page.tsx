import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowRight, BarChart3, Clock, Inbox, Link2, Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdminPage } from "@/lib/auth/admin";
import { getAdminDashboardSummary } from "@/modules/admin/service";
import { formatHumanDateId } from "@/modules/tickets/message-template";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ringkasan · Admin Panel",
  description:
    "Dashboard ringkasan tiket, inventaris terlambat, dan tautan populer Portal E-BIO PENS.",
};

export default async function AdminHomePage() {
  const [{ admin }, summary] = await Promise.all([requireAdminPage(), getAdminDashboardSummary()]);

  const { counts, recentActiveTickets, topLinks } = summary;

  return (
    <div className="space-y-8">
      {/* Greeting & Quick Actions */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-navy-700 font-mono text-xs font-semibold tracking-wider uppercase">
            Meja Pengurus · {admin.role === "admin" ? "Admin Penuh" : "Operator / CP"}
          </p>
          <h1 className="font-heading text-navy-900 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Halo, {admin.name}
          </h1>
          <p className="text-foreground-muted text-sm">
            Pantau antrean pengajuan, barang yang lewat jatuh tempo, dan tautan terpopuler hari ini.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="default" size="sm">
            <Link href="/admin/tiket">
              <Inbox className="size-4" aria-hidden="true" />
              <span>Buka Semua Tiket</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/rekap">
              <BarChart3 className="size-4" aria-hidden="true" />
              <span>Rekap &amp; CSV</span>
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/pengaturan">
              <Settings className="size-4" aria-hidden="true" />
              <span>Pengaturan</span>
            </Link>
          </Button>
        </div>
      </section>

      {/* 4 Live KPI Cards */}
      <section
        aria-label="Statistik Operasional"
        className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <Link
          href="/admin/tiket?status=baru"
          className="border-border bg-surface hover:border-navy-700 rounded-2xl border p-5 shadow-[var(--shadow-card)] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-foreground-muted text-xs font-semibold">Tiket Baru</span>
            <Inbox className="text-navy-700 size-4" aria-hidden="true" />
          </div>
          <p className="font-heading text-navy-900 mt-2 text-3xl font-extrabold">
            {counts.newTickets}
          </p>
          <p className="text-foreground-muted mt-1 text-xs">Menunggu diambil pengurus</p>
        </Link>

        <Link
          href="/admin/tiket?status=diproses"
          className="border-border bg-surface hover:border-navy-700 rounded-2xl border p-5 shadow-[var(--shadow-card)] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-foreground-muted text-xs font-semibold">Sedang Diproses</span>
            <Clock className="text-navy-700 size-4" aria-hidden="true" />
          </div>
          <p className="font-heading text-navy-900 mt-2 text-3xl font-extrabold">
            {counts.processingTickets}
          </p>
          <p className="text-foreground-muted mt-1 text-xs">
            Total selesai: {counts.completedTickets}
          </p>
        </Link>

        <Link
          href="/admin/inventaris"
          className={
            counts.overdueLoans > 0
              ? "hover:border-destructive rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/60 p-5 shadow-[var(--shadow-card)] transition-colors"
              : "border-border bg-surface hover:border-navy-700 rounded-2xl border p-5 shadow-[var(--shadow-card)] transition-colors"
          }
        >
          <div className="flex items-center justify-between">
            <span className="text-foreground-muted text-xs font-semibold">
              Inventaris Terlambat
            </span>
            <AlertTriangle
              className={
                counts.overdueLoans > 0
                  ? "size-4 text-[var(--status-danger-fg)]"
                  : "text-navy-700 size-4"
              }
              aria-hidden="true"
            />
          </div>
          <p
            className={
              counts.overdueLoans > 0
                ? "font-heading mt-2 text-3xl font-extrabold text-[var(--status-danger-fg)]"
                : "font-heading text-navy-900 mt-2 text-3xl font-extrabold"
            }
          >
            {counts.overdueLoans}
          </p>
          <p className="text-foreground-muted mt-1 text-xs">
            {counts.overdueLoans > 0
              ? "Perlu segera ditagih ke PJ"
              : "Semua pengembalian tepat waktu"}
          </p>
        </Link>

        <Link
          href="/admin/shortener"
          className="border-border bg-surface hover:border-navy-700 rounded-2xl border p-5 shadow-[var(--shadow-card)] transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-foreground-muted text-xs font-semibold">Klik Shortlink</span>
            <Link2 className="text-navy-700 size-4" aria-hidden="true" />
          </div>
          <p className="font-heading text-navy-900 mt-2 text-3xl font-extrabold">
            {counts.totalClicks.toLocaleString("id-ID")}
          </p>
          <p className="text-foreground-muted mt-1 text-xs">
            Dari {counts.activeLinks} tautan aktif
          </p>
        </Link>
      </section>

      {/* Two-column Operational Feed: Active Tickets + Top Shortlinks */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="border-border border-b pb-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Antrean Tiket Aktif Terbaru</CardTitle>
                <CardDescription>
                  Tiket berstatus Baru atau Diproses yang perlu perhatian.
                </CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/admin/tiket">
                  <span>Lihat semua</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {recentActiveTickets.length === 0 ? (
              <p className="text-foreground-muted py-6 text-center text-sm">
                Tidak ada tiket aktif yang menunggu. Semua antrean sudah bersih!
              </p>
            ) : (
              <ul className="divide-border divide-y">
                {recentActiveTickets.map((t) => (
                  <li key={t.id} className="py-3 first:pt-0 last:pb-0">
                    <Link
                      href={`/admin/tiket/${t.id}`}
                      className="group flex flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="border-navy-200 bg-navy-50 text-navy-900 rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold">
                            {t.code}
                          </span>
                          <StatusBadge status={t.status} />
                          {t.department ? (
                            <span className="text-foreground-muted text-xs font-medium">
                              {t.department}
                            </span>
                          ) : null}
                        </div>
                        <p className="text-navy-900 group-hover:text-navy-700 truncate text-sm font-bold">
                          {t.title}
                        </p>
                      </div>
                      <div className="text-foreground-muted shrink-0 text-xs sm:text-right">
                        {t.dueDate ? <p>Batas: {formatHumanDateId(t.dueDate)}</p> : null}
                        <p>{t.assignedName ? `Oleh: ${t.assignedName}` : "Belum diambil"}</p>
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="border-border border-b pb-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base">Tautan Terpopuler</CardTitle>
                <CardDescription>Shortlink dengan total klik terbanyak.</CardDescription>
              </div>
              <Button asChild variant="ghost" size="sm">
                <Link href="/admin/shortener">
                  <span>Kelola</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {topLinks.length === 0 ? (
              <p className="text-foreground-muted py-6 text-center text-sm">
                Belum ada tautan pendek yang dibuat.
              </p>
            ) : (
              <ul className="divide-border divide-y">
                {topLinks.map((link) => (
                  <li key={link.id} className="py-3 first:pt-0 last:pb-0">
                    <Link
                      href={`/admin/shortener/${link.id}`}
                      className="group flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-navy-900 group-hover:text-navy-700 truncate font-mono text-xs font-bold">
                          /{link.slug}
                        </p>
                        <p className="text-foreground-muted truncate text-xs">
                          {link.title || link.targetUrl}
                        </p>
                      </div>
                      <span className="border-navy-200 bg-navy-50 text-navy-900 shrink-0 rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold">
                        {link.clickCount} klik
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
