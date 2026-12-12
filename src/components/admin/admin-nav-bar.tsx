"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const ADMIN_TABS = [
  { href: "/admin", label: "Ringkasan", exact: true },
  { href: "/admin/tiket", label: "Tiket", exact: false },
  { href: "/admin/inventaris", label: "Inventaris", exact: false },
  { href: "/admin/shortener", label: "Shortener", exact: false },
  { href: "/admin/telegram", label: "Telegram", exact: false },
  { href: "/admin/rekap", label: "Rekap & CSV", exact: false },
  { href: "/admin/pengaturan", label: "Pengaturan", exact: false },
] as const;

export function AdminNavBar() {
  const pathname = usePathname();

  return (
    <nav aria-label="Navigasi Admin" className="border-border bg-surface-subtle/60 border-t">
      <div className="mx-auto flex max-w-6xl items-center gap-1 overflow-x-auto px-4 py-1.5 sm:px-6">
        {ADMIN_TABS.map((item) => {
          const active = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex min-h-9 items-center rounded-[10px] px-3 text-xs font-semibold whitespace-nowrap transition-colors",
                active
                  ? "bg-navy-900 text-white shadow-xs"
                  : "text-foreground hover:bg-surface hover:text-navy-900",
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
