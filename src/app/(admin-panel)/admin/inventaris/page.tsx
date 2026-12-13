import type { Metadata } from "next";
import { InventoryManager } from "@/components/admin/inventory-manager";
import { requireAdminPage } from "@/lib/auth/admin";
import {
  getInventoryPolicy,
  listAdminLoans,
  listCatalogWithAvailability,
} from "@/modules/inventory/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Inventaris E-BIO · Admin",
  description:
    "Kelola katalog perlengkapan, transaksi peminjaman, foto bukti privat, dan kebijakan.",
};

export default async function AdminInventarisPage() {
  const { admin } = await requireAdminPage();

  const [items, loans, policy] = await Promise.all([
    listCatalogWithAvailability({ includeInactive: true }),
    listAdminLoans({ limit: 80 }),
    getInventoryPolicy(),
  ]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-navy-700 font-mono text-xs font-semibold tracking-wider uppercase">
          Manajemen Perlengkapan Organisasi
        </p>
        <h1 className="font-heading text-navy-900 text-2xl font-extrabold tracking-tight sm:text-3xl">
          Inventaris E-BIO
        </h1>
        <p className="text-foreground-muted max-w-2xl text-sm leading-relaxed">
          Perbarui katalog barang, pantau pinjaman aktif &amp; terlambat, cek foto bukti
          pengembalian privat, dan atur saklar persetujuan peminjaman.
        </p>
      </div>

      <InventoryManager
        initialItems={items}
        initialLoans={loans}
        initialPolicy={policy}
        isSuperAdmin={admin.role === "admin"}
      />
    </div>
  );
}
