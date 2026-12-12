import Link from "next/link";
import { ArrowLeft, Compass, Plus } from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";

export default function NotFoundPage() {
  return (
    <PortalShell>
      <div className="mx-auto flex max-w-lg flex-col justify-center px-4 py-14 sm:py-20">
        <Card className="border-t-navy-700 overflow-hidden border-t-4">
          <CardHeader className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="border-navy-200 bg-navy-50 text-navy-700 flex size-11 items-center justify-center rounded-[10px] border">
                <Compass className="size-5" aria-hidden="true" />
              </span>
              <span className="border-border bg-surface-subtle text-foreground-muted rounded-md border px-2.5 py-1 font-mono text-xs font-semibold">
                404 · TIDAK DITEMUKAN
              </span>
            </div>
            <h1 className="font-heading text-navy-900 text-2xl font-bold tracking-tight">
              Halaman atau tautan tidak ditemukan
            </h1>
            <CardDescription>
              Alamat yang Anda buka tidak tersedia di Portal E-BIO PENS. Periksa kembali ejaan
              tautan pendek atau kembali ke beranda layanan.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-2.5 sm:flex-row">
            <Button asChild size="lg" className="flex-1">
              <Link href="/">
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>Kembali ke Portal</span>
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg" className="flex-1">
              <Link href="/pendekkan">
                <Plus className="size-4" aria-hidden="true" />
                <span>Buat Tautan Pendek</span>
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </PortalShell>
  );
}
