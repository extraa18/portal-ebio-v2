import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, LogIn, ShieldAlert } from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Akses Ditolak",
  description: "Akun Google Anda belum terdaftar dalam daftar admin Portal E-BIO PENS.",
};

export default function AccessDeniedPage() {
  return (
    <PortalShell>
      <div className="mx-auto flex max-w-lg flex-col justify-center px-4 py-14 sm:py-20">
        <Card className="border-t-destructive overflow-hidden border-t-4">
          <CardHeader className="space-y-3">
            <div className="flex size-11 items-center justify-center rounded-[10px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]">
              <ShieldAlert className="size-5" aria-hidden="true" />
            </div>
            <div>
              <h1 className="font-heading text-navy-900 text-2xl font-bold tracking-tight">
                Akun belum terdaftar sebagai pengurus
              </h1>
              <CardDescription className="mt-2">
                Email Google yang Anda pilih belum masuk daftar whitelist Admin Panel Portal E-BIO
                PENS, atau status aksesnya sedang dinonaktifkan.
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            <div className="border-border bg-surface-subtle/70 text-foreground-muted rounded-xl border p-4 text-sm leading-relaxed">
              <p className="text-foreground font-semibold">Perlu akses Admin Panel?</p>
              <p className="mt-1">
                Hubungi <strong>Kadep MEDFO</strong> atau admin aktif E-BIO untuk menambahkan email
                Google Anda melalui menu Pengaturan Admin. Jika Anda menggunakan beberapa akun
                Google, pastikan memilih akun yang sudah didaftarkan.
              </p>
            </div>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Button asChild variant="default" size="lg" className="flex-1">
                <Link href="/admin/login">
                  <LogIn className="size-4" aria-hidden="true" />
                  <span>Coba Akun Google Lain</span>
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="flex-1">
                <Link href="/">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>Kembali ke Beranda</span>
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </PortalShell>
  );
}
