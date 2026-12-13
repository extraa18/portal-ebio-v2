import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { GoogleSignInButton } from "@/components/auth/google-sign-in-button";
import { PortalShell } from "@/components/layout/portal-shell";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";

export const metadata: Metadata = {
  title: "Masuk Admin Panel",
  description: "Login pengurus E-BIO PENS menggunakan akun Google yang terdaftar di whitelist.",
};

const ERROR_MESSAGES: Record<string, string> = {
  oauth_cancelled: "Proses login Google dibatalkan. Silakan coba lagi jika ingin masuk.",
  auth_failed:
    "Gagal memverifikasi sesi Google. Coba ulangi lagi atau pastikan cookies browser aktif.",
  config_missing:
    "Environment Supabase belum diisi di .env.local. Lengkapi konfigurasi terlebih dahulu sebelum mencoba login.",
  server_error:
    "Terjadi kendala sementara saat memeriksa akses whitelist. Coba beberapa saat lagi.",
};

interface AdminLoginPageProps {
  searchParams: Promise<{ error?: string; signed_out?: string; next?: string }>;
}

export default async function AdminLoginPage({ searchParams }: AdminLoginPageProps) {
  const params = await searchParams;
  const errorText = params.error
    ? (ERROR_MESSAGES[params.error] ?? ERROR_MESSAGES.auth_failed)
    : null;
  const isSignedOut = params.signed_out === "1";
  const isConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );

  return (
    <PortalShell>
      <div className="mx-auto flex max-w-md flex-col justify-center px-4 py-12 sm:py-20">
        <Link
          href="/"
          className="text-foreground-muted hover:text-navy-700 mb-6 inline-flex w-fit items-center gap-1.5 text-sm font-medium transition-colors"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Kembali ke Portal E-BIO</span>
        </Link>

        <Card className="border-t-navy-700 overflow-hidden border-t-4">
          <CardHeader className="space-y-4">
            <div className="flex items-center justify-between">
              <Image
                src="/assets/logo ebio/logo ebio_logo ebio.png"
                alt="Logo E-BIO PENS"
                width={36}
                height={36}
                className="size-9 object-contain"
              />
              <span className="border-navy-200 bg-navy-50 text-navy-700 inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold">
                <ShieldCheck className="size-3.5" aria-hidden="true" />
                KHUSUS PENGURUS
              </span>
            </div>
            <div>
              <h1 className="font-heading text-navy-900 text-2xl font-bold tracking-tight">
                Masuk Admin Panel
              </h1>
              <CardDescription className="mt-1.5">
                Khusus pengurus E-BIO PENS (Sekretaris, MEDFO, PJ Inventaris, dan Admin) yang
                email-nya terdaftar di sistem.
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            {isSignedOut ? (
              <div
                role="status"
                className="rounded-[10px] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3.5 py-2.5 text-sm text-[var(--status-success-fg)]"
              >
                Anda telah keluar dari Admin Panel.
              </div>
            ) : null}

            {errorText ? (
              <div
                role="alert"
                className="rounded-[10px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-sm text-[var(--status-danger-fg)]"
              >
                {errorText}
              </div>
            ) : null}

            {!isConfigured && !errorText ? (
              <div
                role="status"
                className="rounded-[10px] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-sm text-[var(--status-warning-fg)]"
              >
                Konfigurasi Supabase di <code className="font-mono">.env.local</code> belum diisi.
                Tombol login akan aktif setelah variabel Supabase dan database terhubung.
              </div>
            ) : null}

            <GoogleSignInButton disabled={!isConfigured} nextPath={params.next ?? "/admin"} />

            <p className="text-foreground-muted pt-2 text-xs leading-relaxed">
              Peminta layanan tidak perlu login. Jika hanya ingin mengajukan surat, desain, pinjam
              barang, atau melacak tiket, langsung gunakan menu di beranda portal.
            </p>
          </CardContent>
        </Card>
      </div>
    </PortalShell>
  );
}
