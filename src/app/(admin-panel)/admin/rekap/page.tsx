import type { Metadata } from "next";
import { AnalyticsRecapView } from "@/components/admin/analytics-recap-view";
import { requireAdminPage } from "@/lib/auth/admin";
import { getMonthlyRecap } from "@/modules/admin/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Rekap Bulanan & CSV · Admin",
  description:
    "Laporan volume tiket bulanan, kecepatan layanan, barang terpopuler, dan ekspor CSV.",
};

export default async function AdminRecapPage() {
  const { admin } = await requireAdminPage();
  const recap = await getMonthlyRecap(6);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-navy-700 font-mono text-xs font-semibold tracking-wider uppercase">
          Laporan &amp; Arsip LPJ
        </p>
        <h1 className="font-heading text-navy-900 text-2xl font-extrabold tracking-tight sm:text-3xl">
          Rekap Bulanan &amp; Ekspor CSV
        </h1>
        <p className="text-foreground-muted max-w-2xl text-sm">
          Ringkasan kinerja layanan tiap bulan yang siap diunduh ke Excel atau Google Sheets untuk
          kebutuhan evaluasi dan LPJ kabinet.
        </p>
      </div>

      <AnalyticsRecapView recap={recap} isSuperAdmin={admin.role === "admin"} />
    </div>
  );
}
