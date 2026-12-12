import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, LogOut, ShieldCheck } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { requireAdminPage } from "@/lib/auth/admin";

export const dynamic = "force-dynamic";

export default async function AdminPanelLayout({ children }: { children: ReactNode }) {
  const { admin } = await requireAdminPage();

  return (
    <div className="bg-background flex min-h-screen flex-col">
      <header className="border-border bg-surface sticky top-0 z-40 border-b">
        <div className="flex h-[3px] w-full" aria-hidden="true">
          <span className="bg-navy-700 w-3/4" />
          <span className="bg-gold-400 w-1/4" />
        </div>
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <Image
              src="/assets/logo ebio/logo ebio_logo ebio.png"
              alt="Logo E-BIO"
              width={28}
              height={28}
              className="size-7 shrink-0 object-contain"
            />
            <div className="min-w-0">
              <p className="font-heading text-navy-900 truncate text-sm font-extrabold sm:text-base">
                Admin Portal E-BIO
              </p>
              <p className="text-foreground-muted truncate text-xs">
                {admin.name} · <span className="font-mono">{admin.email}</span>
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="border-navy-200 bg-navy-50 text-navy-700 hidden items-center gap-1 rounded-md border px-2 py-1 font-mono text-xs font-semibold sm:inline-flex">
              <ShieldCheck className="size-3.5" aria-hidden="true" />
              {admin.role === "admin" ? "ADMIN" : "OPERATOR"}
            </span>
            <Button asChild variant="outline" size="sm">
              <Link href="/">
                <span>Lihat Portal</span>
                <ArrowUpRight className="size-3.5" aria-hidden="true" />
              </Link>
            </Button>
            <form action="/auth/signout" method="POST">
              <Button type="submit" variant="ghost" size="sm" aria-label="Keluar dari Admin Panel">
                <LogOut className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Keluar</span>
              </Button>
            </form>
          </div>
        </div>

        {/* Admin Sub-Navigation Bar */}
        <nav aria-label="Navigasi Admin" className="border-border bg-surface-subtle/60 border-t">
          <div className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-4 py-1.5 sm:px-6">
            <Link
              href="/admin"
              className="text-foreground hover:bg-surface hover:text-navy-900 inline-flex min-h-9 items-center rounded-[10px] px-3 text-xs font-semibold whitespace-nowrap transition-colors"
            >
              Ringkasan
            </Link>
            <Link
              href="/admin/shortener"
              className="text-foreground hover:bg-surface hover:text-navy-900 inline-flex min-h-9 items-center rounded-[10px] px-3 text-xs font-semibold whitespace-nowrap transition-colors"
            >
              Shortener
            </Link>
            <Link
              href="/admin/telegram"
              className="text-foreground hover:bg-surface hover:text-navy-900 inline-flex min-h-9 items-center rounded-[10px] px-3 text-xs font-semibold whitespace-nowrap transition-colors"
            >
              Telegram
            </Link>
            <Link
              href="/admin/inventaris"
              className="text-foreground hover:bg-surface hover:text-navy-900 inline-flex min-h-9 items-center rounded-[10px] px-3 text-xs font-semibold whitespace-nowrap transition-colors"
            >
              Inventaris
            </Link>
          </div>
        </nav>
      </header>

      <main
        id="konten-utama"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6"
      >
        {children}
      </main>
    </div>
  );
}
