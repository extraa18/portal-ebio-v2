"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Lock, Menu, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
}

const PRIMARY_NAV: readonly NavItem[] = [
  { href: "/", label: "Beranda" },
  { href: "/pendekkan", label: "Pendekkan" },
  { href: "/#layanan", label: "Layanan SOP" },
  { href: "/#lacak", label: "Lacak Tiket" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);

  function openDrawer() {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;
    dialog.showModal();
    setDrawerOpen(true);
  }

  function closeDrawer() {
    const dialog = dialogRef.current;
    if (!dialog || !dialog.open) return;
    dialog.close();
    setDrawerOpen(false);
  }

  // Close mobile drawer automatically on route changes
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog?.open) {
      dialog.close();
    }
  }, [pathname]);

  function isCurrentRoute(href: string) {
    if (href === "/") return pathname === "/";
    if (href.startsWith("/#")) return false;
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <header className="border-border bg-surface/95 sticky top-0 z-40 border-b backdrop-blur-xs">
      {/* Subtle 3px architectural E-BIO signature ribbon bar (Navy + Gold) */}
      <div className="flex h-[3px] w-full" aria-hidden="true">
        <span className="bg-navy-700 w-3/4" />
        <span className="bg-gold-400 w-1/4" />
      </div>

      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        {/* Brand Identity */}
        <Link
          href="/"
          className="group flex min-w-0 items-center gap-2.5 rounded-[10px] py-1 pr-2 transition-opacity hover:opacity-90"
        >
          <span className="border-border bg-surface relative flex size-9 shrink-0 items-center justify-center rounded-[10px] border p-1 shadow-[var(--shadow-card)]">
            <Image
              src="/assets/logo ebio/logo ebio_logo ebio.png"
              alt="Logo E-BIO PENS"
              width={28}
              height={28}
              className="size-7 object-contain"
              priority
            />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="flex items-center gap-1.5">
              <span className="font-heading text-navy-900 truncate text-base font-extrabold tracking-tight">
                Portal E-BIO
              </span>
              <span className="border-navy-200 bg-navy-50 text-navy-700 hidden rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold sm:inline-block">
                PENS
              </span>
            </span>
            <span className="text-foreground-muted truncate text-[11px] font-medium">
              Layanan Operasional &amp; Tautan
            </span>
          </span>
        </Link>

        {/* Desktop Inline Navigation */}
        <nav aria-label="Utama" className="hidden items-center gap-1 md:flex">
          <ul className="flex items-center gap-1">
            {PRIMARY_NAV.map((item) => {
              const active = isCurrentRoute(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative inline-flex min-h-10 items-center rounded-[10px] px-3.5 text-sm font-medium transition-colors",
                      active
                        ? "bg-navy-50 text-navy-900 ring-navy-200 font-semibold ring-1 ring-inset"
                        : "text-foreground-muted hover:bg-surface-subtle hover:text-foreground",
                    )}
                  >
                    <span>{item.label}</span>
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="bg-gold-400 absolute inset-x-3 bottom-1 h-0.5 rounded-full"
                      />
                    ) : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {/* Right Actions */}
        <div className="flex shrink-0 items-center gap-2">
          <Button asChild variant="outline" size="sm" className="hidden md:inline-flex">
            <Link href="/admin">
              <Lock className="text-navy-700 size-3.5" aria-hidden="true" />
              <span>Admin</span>
            </Link>
          </Button>

          {/* Mobile Drawer Trigger (native <dialog> modal) */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-10 px-3 md:hidden"
            aria-expanded={drawerOpen}
            aria-controls="mobile-nav-drawer"
            onClick={openDrawer}
          >
            <Menu className="text-navy-700 size-4" aria-hidden="true" />
            <span>Menu</span>
          </Button>
        </div>
      </div>

      {/* Native <dialog> Navigation Drawer (handles inert backdrop, Escape, focus restore) */}
      <dialog
        ref={dialogRef}
        id="mobile-nav-drawer"
        aria-label="Navigasi Portal E-BIO"
        className="mobile-nav-dialog"
        onClose={() => setDrawerOpen(false)}
        onClick={(event) => {
          // Dismiss on backdrop click
          if (event.target === dialogRef.current) {
            closeDrawer();
          }
        }}
      >
        <div className="flex h-full flex-col justify-between">
          <div>
            <div className="border-border flex items-center justify-between border-b px-4 py-3.5">
              <div className="flex items-center gap-2.5">
                <Image
                  src="/assets/logo ebio/logo ebio_logo ebio.png"
                  alt=""
                  width={26}
                  height={26}
                  className="size-6.5 object-contain"
                />
                <span className="font-heading text-navy-900 text-base font-bold">Portal E-BIO</span>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Tutup menu"
                onClick={closeDrawer}
              >
                <X className="size-5" aria-hidden="true" />
              </Button>
            </div>

            <nav aria-label="Menu Mobile" className="p-4">
              <ul className="space-y-1.5">
                {PRIMARY_NAV.map((item) => {
                  const active = isCurrentRoute(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        onClick={closeDrawer}
                        className={cn(
                          "flex min-h-12 items-center justify-between rounded-[10px] px-3.5 text-sm font-semibold transition-colors",
                          active
                            ? "border-gold-400 bg-navy-50 text-navy-900 border-l-4"
                            : "text-foreground hover:bg-surface-subtle",
                        )}
                      >
                        <span>{item.label}</span>
                        <ArrowUpRight className="text-foreground-muted size-4" aria-hidden="true" />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
          </div>

          <div className="border-border bg-surface-subtle/60 border-t p-4">
            <Button asChild variant="default" size="lg" className="w-full" onClick={closeDrawer}>
              <Link href="/admin">
                <Lock className="size-4" aria-hidden="true" />
                <span>Masuk Admin Panel</span>
              </Link>
            </Button>
            <p className="text-foreground-muted mt-3 text-center text-xs">
              Khusus pengurus E-BIO yang terdaftar di whitelist.
            </p>
          </div>
        </div>
      </dialog>
    </header>
  );
}
