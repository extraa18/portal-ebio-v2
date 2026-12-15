"use client";

import Link from "next/link";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { useEffect } from "react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface PortalErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function PortalError({ error, reset }: PortalErrorProps) {
  useEffect(() => {
    console.error(
      `[PortalError] Terjadi kesalahan tampilan${error.digest ? ` (digest=${error.digest})` : ""}`,
    );
  }, [error.digest]);

  return (
    <PortalShell>
      <div className="mx-auto flex max-w-lg flex-col justify-center px-4 py-14 sm:py-20">
        <Card className="border-t-destructive overflow-hidden border-t-4">
          <CardHeader className="space-y-4">
            <div className="flex size-11 items-center justify-center rounded-[10px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]">
              <AlertTriangle className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <CardTitle className="text-xl">Halaman mengalami gangguan sementara</CardTitle>
              <CardDescription className="text-sm leading-relaxed">
                Koneksi ke server atau database sedang tersendat. Data pengajuan yang sudah kamu isi
                sebelumnya tidak hilang—silakan muat ulang halaman ini.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-2.5">
              <Button type="button" variant="default" onClick={() => reset()}>
                <RotateCcw className="size-4" aria-hidden="true" />
                <span>Coba Muat Ulang</span>
              </Button>
              <Button asChild variant="outline">
                <Link href="/">
                  <Home className="size-4" aria-hidden="true" />
                  <span>Kembali ke Beranda</span>
                </Link>
              </Button>
            </div>
            {error.digest ? (
              <p className="text-foreground-muted font-mono text-[11px]">
                Kode referensi: {error.digest}
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </PortalShell>
  );
}
