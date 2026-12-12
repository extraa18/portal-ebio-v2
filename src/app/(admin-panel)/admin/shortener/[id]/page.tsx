import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { LinkAnalyticsView } from "@/components/admin/link-analytics-view";
import { CopyUrlButton } from "@/components/shortener/copy-url-button";
import { QrCodePanel } from "@/components/shortener/qr-code-panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { requireAdminPage } from "@/lib/auth/admin";
import { getLinkAnalytics } from "@/modules/shortener/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Statistik Tautan | Admin",
  description: "Detail statistik klik harian, perangkat, dan sumber referrer tautan pendek E-BIO.",
};

interface AdminShortenerDetailProps {
  params: Promise<{ id: string }>;
}

function formatDateId(date: Date | null): string {
  if (!date) return "Permanen";
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export default async function AdminShortenerDetailPage({ params }: AdminShortenerDetailProps) {
  await requireAdminPage();

  const { id: rawId } = await params;
  const linkId = Number(rawId);
  if (!Number.isSafeInteger(linkId) || linkId <= 0) {
    notFound();
  }

  const analytics = await getLinkAnalytics(linkId, 30);
  if (!analytics) {
    notFound();
  }

  const { link, isExpired, dailySeries, devices, topReferrers } = analytics;
  const origin = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  const shortUrl = `${origin}/${link.slug}`;

  const badgeStatus = !link.active ? "nonaktif" : isExpired ? "kedaluwarsa" : "aktif";
  const clicks30d = dailySeries.reduce((sum, d) => sum + d.clicks, 0);

  return (
    <div className="space-y-6">
      <Link
        href="/admin/shortener"
        className="text-foreground-muted hover:text-navy-700 inline-flex items-center gap-1.5 text-sm font-medium transition-colors"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        <span>Kembali ke Daftar Shortener</span>
      </Link>

      {/* Link Summary Header + QR Code */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        <div className="border-border bg-surface space-y-4 rounded-2xl border p-6 shadow-[var(--shadow-card)] lg:col-span-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="border-navy-200 bg-navy-50 text-navy-900 rounded-md border px-2.5 py-1 font-mono text-sm font-bold">
              /{link.slug}
            </span>
            <StatusBadge status={badgeStatus} />
          </div>

          <div className="space-y-1.5">
            <h1 className="font-heading text-navy-900 text-2xl font-extrabold">
              {link.title || `Statistik /${link.slug}`}
            </h1>
            <a
              href={link.targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-navy-700 inline-flex max-w-full items-center gap-1.5 text-sm break-all underline-offset-4 hover:underline"
            >
              <span>{link.targetUrl}</span>
              <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <CopyUrlButton value={shortUrl} label="Salin Tautan Pendek" variant="gold" size="sm" />
          </div>

          <div className="border-border grid grid-cols-2 gap-3 border-t pt-4 sm:grid-cols-4">
            <div>
              <p className="text-foreground-muted font-mono text-[11px] uppercase">Total Klik</p>
              <p className="font-heading text-navy-900 mt-0.5 text-xl font-extrabold">
                {link.clickCount.toLocaleString("id-ID")}
              </p>
            </div>
            <div>
              <p className="text-foreground-muted font-mono text-[11px] uppercase">30 Hari</p>
              <p className="font-heading text-navy-700 mt-0.5 text-xl font-extrabold">
                {clicks30d.toLocaleString("id-ID")}
              </p>
            </div>
            <div>
              <p className="text-foreground-muted font-mono text-[11px] uppercase">Dibuat</p>
              <p className="text-foreground mt-0.5 text-xs font-semibold">
                {formatDateId(link.createdAt)}
              </p>
            </div>
            <div>
              <p className="text-foreground-muted font-mono text-[11px] uppercase">Kedaluwarsa</p>
              <p className="text-foreground mt-0.5 text-xs font-semibold">
                {formatDateId(link.expiresAt)}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4">
          <QrCodePanel url={shortUrl} slug={link.slug} compact />
        </div>
      </div>

      {/* Charts & Breakdowns */}
      <LinkAnalyticsView dailySeries={dailySeries} devices={devices} topReferrers={topReferrers} />
    </div>
  );
}
