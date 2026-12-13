import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { ShortenerWorkbench } from "@/components/shortener/shortener-workbench";
import { getAppHost } from "@/lib/app-url";

export const metadata: Metadata = {
  title: "Pendekkan Tautan",
  description:
    "Pemendek tautan resmi Organisasi E-BIO PENS dengan alias kustom, cek ketersediaan langsung, dan QR Code PNG/SVG siap cetak.",
};

export default function ShortenerPage() {
  const hostLabel = getAppHost();

  return (
    <PortalShell>
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 sm:py-10">
        <div className="space-y-3">
          <Link
            href="/"
            className="text-foreground-muted hover:text-navy-700 inline-flex items-center gap-1.5 text-sm font-medium transition-colors"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>

          <h1 className="font-heading text-navy-900 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Pendekkan Tautan
          </h1>
        </div>

        <ShortenerWorkbench hostLabel={hostLabel} />
      </div>
    </PortalShell>
  );
}
