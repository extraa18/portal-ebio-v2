import type { Metadata } from "next";
import { ShortenerManager, type AdminShortlinkItem } from "@/components/admin/shortener-manager";
import { getAppOrigin } from "@/lib/app-url";
import { requireAdminPage } from "@/lib/auth/admin";
import { listLinksForAdmin } from "@/modules/shortener/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Kelola Shortener | Admin",
  description:
    "Dashboard pengelolaan tautan pendek, QR Code, dan statistik klik Portal E-BIO PENS.",
};

export default async function AdminShortenerPage() {
  // Explicit server-side admin guard (DEC-009)
  await requireAdminPage();

  const rows = await listLinksForAdmin({ limit: 200 });
  const initialLinks: AdminShortlinkItem[] = rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    targetUrl: row.targetUrl,
    title: row.title,
    clickCount: row.clickCount,
    expiresAt: row.expiresAt ? row.expiresAt.toISOString() : null,
    active: row.active,
    createdAt: row.createdAt.toISOString(),
  }));

  const origin = getAppOrigin();

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-navy-700 font-mono text-xs font-semibold tracking-wider uppercase">
          Modul Shortener
        </p>
        <h1 className="font-heading text-navy-900 text-2xl font-extrabold sm:text-3xl">
          Kelola Tautan Pendek
        </h1>
        <p className="text-foreground-muted text-sm">
          Cari, ubah tujuan, nonaktifkan, unduh ulang QR Code E-BIO, atau buka statistik klik tiap
          tautan.
        </p>
      </div>

      <ShortenerManager initialLinks={initialLinks} origin={origin} />
    </div>
  );
}
