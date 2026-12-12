import Image from "next/image";
import Link from "next/link";
import { MessageSquare, Palette, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";

interface MedfoStudioHeaderProps {
  active: "desain" | "konsul";
  prefix: "DSN" | "KSL";
  title: string;
  subtitle: string;
}

/**
 * Expressive "Studio Kreatif MEDFO" banner for Request Desain & Konsul Desain (PRD Prompt 5 / DEC-011).
 * Uses Deep Navy (#092A47), subtle artboard dot grid, E-BIO Gold (#F2CA13) signature stripe,
 * official MEDFO emblem, and a 1-click mode switcher — while staying firmly within E-BIO's design system.
 */
export function MedfoStudioHeader({ active, prefix, title, subtitle }: MedfoStudioHeaderProps) {
  return (
    <header className="border-navy-900 bg-navy-900 overflow-hidden rounded-2xl border text-white shadow-[var(--shadow-lift)]">
      {/* E-BIO Gold Studio Accent Ribbon */}
      <div className="bg-gold-400 h-1.5 w-full" aria-hidden="true" />

      <div
        className="space-y-5 p-5 sm:p-6"
        style={{
          backgroundImage: "radial-gradient(rgba(242, 202, 19, 0.14) 1px, transparent 1px)",
          backgroundSize: "18px 18px",
        }}
      >
        {/* Top Row: MEDFO Logo + Unit + Prefix Badge */}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white p-1.5 shadow-sm">
              <Image
                src="/assets/medfo 1.png"
                alt="Logo Departemen MEDFO E-BIO"
                width={38}
                height={38}
                className="size-9 object-contain"
                priority
              />
            </span>
            <div>
              <p className="text-gold-400 font-mono text-xs font-semibold tracking-wider uppercase">
                Studio Kreatif · Departemen MEDFO
              </p>
              <h1 className="font-heading text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {title}
              </h1>
            </div>
          </div>

          <span className="border-gold-400 bg-gold-400 rounded-md border px-2.5 py-1 font-mono text-xs font-bold text-[#131313]">
            {prefix}
          </span>
        </div>

        <p className="text-navy-100/90 max-w-2xl text-sm leading-relaxed">{subtitle}</p>

        {/* Quick Mode Switcher: Request Desain vs Konsul Desain */}
        <nav
          aria-label="Pilih layanan MEDFO"
          className="grid grid-cols-1 gap-2 rounded-xl border border-white/15 bg-white/[0.06] p-1.5 sm:grid-cols-2"
        >
          <Link
            href="/sop/desain"
            aria-current={active === "desain" ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center justify-between gap-2 rounded-[10px] px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm",
              active === "desain"
                ? "bg-gold-400 text-[#131313] shadow-xs"
                : "text-navy-100 hover:bg-white/10 hover:text-white",
            )}
          >
            <span className="inline-flex items-center gap-2">
              <Palette className="size-4 shrink-0" aria-hidden="true" />
              <span>Request Desain</span>
            </span>
            <span
              className={cn(
                "rounded px-1.5 py-0.5 font-mono text-[10px] font-bold",
                active === "desain"
                  ? "bg-[#131313]/10 text-[#131313]"
                  : "text-gold-400 bg-white/10",
              )}
            >
              DSN
            </span>
          </Link>

          <Link
            href="/sop/konsul"
            aria-current={active === "konsul" ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center justify-between gap-2 rounded-[10px] px-3.5 py-2 text-xs font-bold transition-colors sm:text-sm",
              active === "konsul"
                ? "bg-gold-400 text-[#131313] shadow-xs"
                : "text-navy-100 hover:bg-white/10 hover:text-white",
            )}
          >
            <span className="inline-flex items-center gap-2">
              <MessageSquare className="size-4 shrink-0" aria-hidden="true" />
              <span>Konsul Desain</span>
            </span>
            <span
              className={cn(
                "rounded px-1.5 py-0.5 font-mono text-[10px] font-bold",
                active === "konsul"
                  ? "bg-[#131313]/10 text-[#131313]"
                  : "text-gold-400 bg-white/10",
              )}
            >
              KSL
            </span>
          </Link>
        </nav>

        <p className="text-navy-200 inline-flex items-center gap-1.5 text-xs font-medium">
          <ShieldCheck className="text-gold-400 size-3.5 shrink-0" aria-hidden="true" />
          <span>
            Kontak WA &amp; NRP hanya terlihat oleh tim MEDFO — tidak pernah tampil di pelacakan
            publik.
          </span>
        </p>
      </div>
    </header>
  );
}
