import type { Metadata } from "next";
import Link from "next/link";
import { Palette } from "lucide-react";
import { SettingsManager } from "@/components/admin/settings-manager";
import { Button } from "@/components/ui/button";
import { requireAdminPage } from "@/lib/auth/admin";
import { getLastRetentionReport, isEnvRetentionDryRunOnlyLocked } from "@/modules/admin/retention";
import { getAllEditableSettings, listAdminAccounts } from "@/modules/admin/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Pengaturan Portal · Admin",
  description:
    "Ubah daftar departemen, jenis surat, kontak CP, whitelist admin, slug dicadangkan, dan aturan retensi tanpa coding.",
};

export default async function AdminSettingsPage() {
  const { admin } = await requireAdminPage();
  const [settings, adminAccounts, lastRetentionReport] = await Promise.all([
    getAllEditableSettings(),
    listAdminAccounts(),
    getLastRetentionReport(),
  ]);
  const retentionDryRunEnvLocked = isEnvRetentionDryRunOnlyLocked();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <p className="text-navy-700 font-mono text-xs font-semibold tracking-wider uppercase">
            Konfigurasi Dinamis Tanpa Coding
          </p>
          <h1 className="font-heading text-navy-900 text-2xl font-extrabold tracking-tight sm:text-3xl">
            Pengaturan Portal E-BIO
          </h1>
          <p className="text-foreground-muted max-w-2xl text-sm">
            Semua pilihan form, kontak CP tiap layanan, whitelist pengurus, dan kebijakan retensi
            data dapat diperbarui langsung dari sini tanpa perlu deploy ulang.
          </p>
        </div>
        <Button asChild variant="outline" size="sm" className="w-fit shrink-0">
          <Link href="/dev/styleguide">
            <Palette className="size-3.5" aria-hidden="true" />
            <span>Design System</span>
          </Link>
        </Button>
      </div>

      <SettingsManager
        initialSettings={settings}
        initialAdmins={adminAccounts}
        initialLastRetentionReport={lastRetentionReport}
        retentionDryRunEnvLocked={retentionDryRunEnvLocked}
        currentAdminId={admin.id}
        isSuperAdmin={admin.role === "admin"}
      />
    </div>
  );
}
