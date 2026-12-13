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
      <h1 className="font-heading text-navy-900 text-2xl font-extrabold tracking-tight sm:text-3xl">
        Rekap Bulanan &amp; Ekspor CSV
      </h1>

      <AnalyticsRecapView recap={recap} isSuperAdmin={admin.role === "admin"} />
    </div>
  );
}
