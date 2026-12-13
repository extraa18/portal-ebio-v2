import type { Metadata } from "next";
import { TicketsManager } from "@/components/admin/tickets-manager";
import { requireAdminPage } from "@/lib/auth/admin";
import { getSettingValue } from "@/lib/settings";
import { queryAdminTickets } from "@/modules/admin/service";
import type { FormOptionItem } from "@/modules/forms/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Daftar Tiket · Admin",
  description: "Kelola seluruh tiket Permintaan Surat, Request Desain, Konsul, dan Inventaris.",
};

interface AdminTicketsPageProps {
  searchParams: Promise<{ status?: string; service?: string }>;
}

export default async function AdminTicketsPage({ searchParams }: AdminTicketsPageProps) {
  await requireAdminPage();
  const sp = await searchParams;

  const [ticketResult, deptOptions] = await Promise.all([
    queryAdminTickets({
      status: sp.status,
      service: sp.service,
      limit: 100,
    }),
    getSettingValue<FormOptionItem[]>("departments", []),
  ]);

  const departments = Array.isArray(deptOptions) ? deptOptions.map((d) => d.value) : [];

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <p className="text-navy-700 font-mono text-xs font-semibold tracking-wider uppercase">
          Semua Layanan SOP
        </p>
        <h1 className="font-heading text-navy-900 text-2xl font-extrabold tracking-tight sm:text-3xl">
          Daftar Tiket Masuk
        </h1>
        <p className="text-foreground-muted text-sm">
          Saring pengajuan berdasarkan layanan, status, departemen, atau rentang tanggal. Klik kode
          tiket untuk membuka rincian lengkap dan membalas peminta.
        </p>
      </div>

      <TicketsManager
        initialTickets={ticketResult.items}
        initialTotalCount={ticketResult.totalCount}
        departments={departments}
        initialStatus={sp.status ?? "all"}
        initialService={sp.service ?? "all"}
      />
    </div>
  );
}
