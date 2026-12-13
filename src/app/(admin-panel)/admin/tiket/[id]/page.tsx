import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { TicketDetailView } from "@/components/admin/ticket-detail-view";
import { requireAdminPage } from "@/lib/auth/admin";
import { getAdminTicketDetail } from "@/modules/admin/service";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Detail Tiket · Admin",
};

interface AdminTicketDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function AdminTicketDetailPage({ params }: AdminTicketDetailPageProps) {
  const { admin } = await requireAdminPage();
  const { id } = await params;
  const ticketId = Number(id);
  if (!Number.isSafeInteger(ticketId) || ticketId <= 0) {
    notFound();
  }

  const detail = await getAdminTicketDetail(ticketId);
  if (!detail) {
    notFound();
  }

  return (
    <div className="space-y-5">
      <Link
        href="/admin/tiket"
        className="text-foreground-muted hover:text-navy-700 inline-flex items-center gap-1.5 text-sm font-medium transition-colors"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        <span>Kembali ke Daftar Tiket</span>
      </Link>

      <TicketDetailView initialDetail={detail} isSuperAdmin={admin.role === "admin"} />
    </div>
  );
}
