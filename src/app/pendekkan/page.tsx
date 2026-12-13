import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { ShortenerWorkbench } from "@/components/shortener/shortener-workbench";

export const metadata: Metadata = {
  title: "Pendekkan Tautan",
  description:
    "Pemendek tautan resmi Organisasi E-BIO PENS dengan alias kustom, cek ketersediaan langsung, dan QR Code PNG/SVG siap cetak.",
};

function getDisplayHost(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  try {
    return new URL(raw).host;
  } catch {
    return "portal-ebio-v2.vercel.app";
  }
}

export default function ShortenerPage() {
  const hostLabel = getDisplayHost();

  return (
    <PortalShell>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 sm:px-6 sm:py-12">
        <div className="space-y-3">
          <Link
            href="/"
            className="text-foreground-muted hover:text-navy-700 inline-flex items-center gap-1.5 text-sm font-medium transition-colors"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>

          <div className="max-w-2xl space-y-2">
            <p className="text-navy-700 inline-flex items-center gap-2 font-mono text-xs font-semibold tracking-wide uppercase">
              <span className="bg-gold-400 size-2 rounded-[2px]" aria-hidden="true" />
              <span>Pemendek Tautan E-BIO</span>
            </p>
            <h1 className="font-heading text-navy-900 text-3xl font-extrabold tracking-tight sm:text-4xl">
              Pendekkan tautan kegiatan dalam hitungan detik.
            </h1>
            <p className="text-foreground-muted text-sm leading-relaxed sm:text-base">
              Buat tautan ringkas langsung di akar domain E-BIO, cek ketersediaan alias secara
              langsung, dan unduh QR Code siap pasang untuk poster maupun broadcast WhatsApp.
            </p>
          </div>
        </div>

        <ShortenerWorkbench hostLabel={hostLabel} />
      </div>
    </PortalShell>
  );
}
