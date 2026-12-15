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

interface AccessDeniedPageProps {
  searchParams?: Promise<{ reason?: string }>;
}

export default async function AccessDeniedPage({ searchParams }: AccessDeniedPageProps) {
  const resolved = searchParams ? await searchParams : {};
  const isSuperAdminOnly = resolved.reason === "admin_only";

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
                {isSuperAdminOnly
                  ? "Halaman khusus Admin Penuh"
                  : "Akun belum terdaftar sebagai pengurus"}
              </h1>
              <CardDescription className="mt-2">
                {isSuperAdminOnly
                  ? "Halaman Pengaturan Portal dan Bot Telegram hanya dapat diakses oleh pengurus dengan peran Admin Penuh."
                  : "Email Google yang Anda pilih belum masuk daftar whitelist Admin Panel Portal E-BIO PENS, atau status aksesnya sedang dinonaktifkan."}
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            <p className="border-border bg-surface-subtle/70 text-foreground-muted rounded-xl border p-3.5 text-sm">
              {isSuperAdminOnly
                ? "Akun Operator tetap dapat mengelola tiket, inventaris, shortener, dan rekap."
                : "Hubungi admin E-BIO untuk mendaftarkan email Google Anda."}
            </p>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              {isSuperAdminOnly ? (
                <Button asChild variant="default" size="lg" className="flex-1">
                  <Link href="/admin">
                    <ArrowLeft className="size-4" aria-hidden="true" />
                    <span>Kembali ke Admin Panel</span>
                  </Link>
                </Button>
              ) : (
                <Button asChild variant="default" size="lg" className="flex-1">
                  <Link href="/admin/login">
                    <LogIn className="size-4" aria-hidden="true" />
                    <span>Coba Akun Google Lain</span>
                  </Link>
                </Button>
              )}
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
