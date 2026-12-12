import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Clock } from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";

export const metadata: Metadata = {
  title: "Lacak Status Tiket",
  description: "Pelacakan publik status pengajuan layanan E-BIO PENS tanpa login.",
};

interface TrackTicketPageProps {
  params: Promise<{ kode: string }>;
}

export default async function TrackTicketPlaceholderPage({ params }: TrackTicketPageProps) {
  const { kode } = await params;
  const normalizedCode = decodeURIComponent(kode).toUpperCase();

  return (
    <PortalShell>
      <div className="mx-auto max-w-xl px-4 py-12 sm:py-16">
        <Link
          href="/"
          className="text-foreground-muted hover:text-navy-700 mb-6 inline-flex items-center gap-1.5 text-sm font-medium transition-colors"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Kembali ke Beranda</span>
        </Link>

        <Card>
          <CardHeader className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="border-navy-200 bg-navy-50 text-navy-900 rounded-md border px-2.5 py-1 font-mono text-sm font-semibold">
                {normalizedCode}
              </span>
              <StatusBadge status="baru" />
            </div>
            <h1 className="font-heading text-navy-900 text-2xl font-bold tracking-tight">
              Pelacakan Tiket Publik
            </h1>
            <CardDescription>
              Halaman ini akan menampilkan status terkini dan riwayat progres tiket secara real-time
              tanpa menampilkan data kontak pribadi peminta.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="border-border bg-surface-subtle/70 text-foreground-muted flex items-start gap-3 rounded-xl border p-4 text-sm">
              <Clock className="text-navy-700 mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>
                Kueri pelacakan tiket langsung ke database akan aktif penuh pada{" "}
                <strong className="text-foreground">Tahap 3</strong> bersama engine form dan
                generator tiket otomatis.
              </p>
            </div>
            <Button asChild variant="outline">
              <Link href="/">Cari Kode Lain di Beranda</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </PortalShell>
  );
}
