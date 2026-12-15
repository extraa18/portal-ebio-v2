"use client";

import Link from "next/link";
import { AlertTriangle, LayoutDashboard, RotateCcw } from "lucide-react";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface AdminErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function AdminPanelError({ error, reset }: AdminErrorProps) {
  useEffect(() => {
    console.error(
      `[AdminPanelError] Terjadi kesalahan panel admin${error.digest ? ` (digest=${error.digest})` : ""}`,
    );
  }, [error.digest]);

  return (
    <div className="mx-auto max-w-lg py-10">
      <Card className="border-t-destructive overflow-hidden border-t-4">
        <CardHeader className="space-y-3">
          <div className="flex size-10 items-center justify-center rounded-[10px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]">
            <AlertTriangle className="size-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <CardTitle className="text-lg">Gagal memuat data Admin Panel</CardTitle>
            <CardDescription className="text-sm leading-relaxed">
              Kemungkinan koneksi ke database Supabase sedang jeda sejenak atau sesi login perlu
              disegarkan. Coba muat ulang halaman ini.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2.5">
            <Button type="button" variant="default" onClick={() => reset()}>
              <RotateCcw className="size-4" aria-hidden="true" />
              <span>Muat Ulang Data</span>
            </Button>
            <Button asChild variant="outline">
              <Link href="/admin">
                <LayoutDashboard className="size-4" aria-hidden="true" />
                <span>Ke Ringkasan Admin</span>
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
  );
}
