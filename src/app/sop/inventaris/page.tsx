import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Box, ShieldCheck } from "lucide-react";
import { InventoryPortal } from "@/components/inventory/inventory-portal";
import { PortalShell } from "@/components/layout/portal-shell";
import { getSettingValue } from "@/lib/settings";
import type { FormOptionItem } from "@/modules/forms/types";
import { getTodayWibDateString } from "@/modules/forms/validators";
import {
  getInventoryPolicy,
  listCatalogWithAvailability,
  listPublicLoans,
} from "@/modules/inventory/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Inventaris E-BIO (INV)",
  description:
    "Katalog perlengkapan Organisasi E-BIO PENS, peminjaman multi-barang anti-bentrok, dan pengembalian dengan foto bukti.",
};

export default async function InventarisPage() {
  const todayWib = getTodayWibDateString();
  const [catalog, loans, rawDepts, policy] = await Promise.all([
    listCatalogWithAvailability({ borrowDate: todayWib, dueDate: todayWib }),
    listPublicLoans({ limit: 50 }),
    getSettingValue<FormOptionItem[]>("departments", []),
    getInventoryPolicy(),
  ]);

  const departments = Array.isArray(rawDepts)
    ? rawDepts.filter((d) => d && d.active !== false)
    : [];

  return (
    <PortalShell>
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
        <Link
          href="/"
          className="text-foreground-muted hover:text-navy-700 inline-flex items-center gap-1.5 text-sm font-medium transition-colors"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Kembali ke Beranda</span>
        </Link>

        <header className="border-border bg-surface rounded-2xl border border-l-4 border-l-[var(--status-success-border)] p-5 shadow-[var(--shadow-card)] sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]">
                <Box className="size-5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-mono text-xs font-semibold tracking-wider text-[var(--status-success-fg)] uppercase">
                  PJ Inventaris E-BIO
                </p>
                <h1 className="font-heading text-navy-900 text-2xl font-extrabold tracking-tight sm:text-3xl">
                  Inventaris E-BIO
                </h1>
              </div>
            </div>
            <span className="rounded-md border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2.5 py-1 font-mono text-xs font-bold text-[var(--status-success-fg)]">
              INV
            </span>
          </div>

          <p className="text-foreground-muted mt-3 text-sm leading-relaxed">
            Cek ketersediaan perlengkapan organisasi berdasarkan tanggal kegiatan, pinjam beberapa
            barang sekaligus tanpa risiko bentrok jadwal, lalu konfirmasi pengembalian dengan foto
            bukti langsung dari HP.
          </p>

          <p className="text-foreground-muted mt-3 inline-flex items-center gap-1.5 text-xs font-medium">
            <ShieldCheck className="text-navy-700 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Foto bukti pengembalian &amp; nomor WhatsApp PJ disimpan privat — hanya dapat dilihat
              oleh pengurus.
            </span>
          </p>
        </header>

        <InventoryPortal
          initialCatalog={catalog}
          initialLoans={loans}
          departments={departments}
          policy={policy}
          todayWib={todayWib}
        />
      </div>
    </PortalShell>
  );
}
