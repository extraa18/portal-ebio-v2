"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { ArrowRight, Box, FileText, Link2, MessageSquare, Palette, QrCode } from "lucide-react";
import { QuickTrackBar } from "@/components/home/quick-track-bar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface ServiceCardData {
  prefix: string;
  unit: string;
  title: string;
  description: string;
  warning?: string;
  href: string;
  ctaLabel: string;
  spanClass: string;
  accentBarClass: string;
  iconBgClass: string;
  icon: "surat" | "desain" | "konsul" | "inventaris";
}

const SERVICES: readonly ServiceCardData[] = [
  {
    prefix: "SRT",
    unit: "Sekretaris E-BIO",
    title: "Permintaan Surat",
    description: "Pengajuan surat resmi ke Sekretaris.",
    href: "/sop/surat",
    ctaLabel: "Ajukan Surat",
    spanClass: "md:col-span-7",
    accentBarClass: "border-l-navy-700",
    iconBgClass: "bg-navy-50 text-navy-700 border-navy-200",
    icon: "surat",
  },
  {
    prefix: "DSN",
    unit: "Departemen MEDFO",
    title: "Request Desain",
    description: "Pengajuan desain publikasi ke MEDFO.",
    warning: "Minimal 3 hari kerja sebelum tayang.",
    href: "/sop/desain",
    ctaLabel: "Request Desain",
    spanClass: "md:col-span-5",
    accentBarClass: "border-l-gold-400",
    iconBgClass: "bg-gold-50 text-gold-800 border-gold-400/60",
    icon: "desain",
  },
  {
    prefix: "KSL",
    unit: "Departemen MEDFO",
    title: "Konsul Desain",
    description: "Diskusi konsep visual bersama MEDFO.",
    href: "/sop/konsul",
    ctaLabel: "Mulai Konsul",
    spanClass: "md:col-span-5",
    accentBarClass: "border-l-foreground",
    iconBgClass: "bg-surface-subtle text-foreground border-border",
    icon: "konsul",
  },
  {
    prefix: "INV",
    unit: "PJ Inventaris E-BIO",
    title: "Inventaris E-BIO",
    description: "Peminjaman dan pengembalian perlengkapan E-BIO.",
    href: "/sop/inventaris",
    ctaLabel: "Buka Inventaris",
    spanClass: "md:col-span-7",
    accentBarClass: "border-l-[var(--status-success-border)]",
    iconBgClass:
      "bg-[var(--status-success-bg)] text-[var(--status-success-fg)] border-[var(--status-success-border)]",
    icon: "inventaris",
  },
];

function ServiceIcon({ type }: { type: ServiceCardData["icon"] }) {
  switch (type) {
    case "surat":
      return <FileText className="size-5" aria-hidden="true" />;
    case "desain":
      return <Palette className="size-5" aria-hidden="true" />;
    case "konsul":
      return <MessageSquare className="size-5" aria-hidden="true" />;
    case "inventaris":
      return <Box className="size-5" aria-hidden="true" />;
  }
}

export function LandingHub({ hostLabel }: { hostLabel: string }) {
  return (
    <div className="space-y-10 pb-12 sm:space-y-14 sm:pb-16">
      {/* Band 1: Utility Hero */}
      <section className="border-border bg-surface border-b">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-12 lg:items-start lg:gap-8">
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: "easeOut" }}
            className="space-y-5 lg:col-span-7"
          >
            <h1 className="font-heading text-navy-900 text-3xl leading-[1.12] font-extrabold tracking-tight sm:text-4xl lg:text-[2.65rem]">
              Layanan operasional dan pemendek tautan E-BIO PENS.
            </h1>

            <div
              id="lacak"
              className="border-border bg-background scroll-mt-24 rounded-2xl border p-4 sm:p-5"
            >
              <QuickTrackBar />
            </div>
          </motion.div>

          {/* Shortener Anchor Card */}
          <motion.aside
            id="shortener"
            aria-label="Pemendek Tautan E-BIO"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, delay: 0.04, ease: "easeOut" }}
            className="border-navy-900 bg-navy-900 scroll-mt-24 overflow-hidden rounded-2xl border text-white shadow-[var(--shadow-lift)] lg:col-span-5"
          >
            <div className="bg-gold-400 h-1.5 w-full" aria-hidden="true" />
            <div className="space-y-4 p-5 sm:p-6">
              <div className="flex items-center gap-2.5">
                <span className="text-gold-400 flex size-10 items-center justify-center rounded-[10px] bg-white/10">
                  <Link2 className="size-5" aria-hidden="true" />
                </span>
                <h2 className="font-heading text-xl font-bold text-white">Pendekkan Tautan</h2>
              </div>

              <div className="flex items-center justify-between gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-3.5 py-2.5">
                <p className="text-gold-400 truncate font-mono text-sm font-semibold">
                  {hostLabel}/webinar-beasiswa
                </p>
                <QrCode className="text-gold-400 size-4 shrink-0" aria-hidden="true" />
              </div>

              <div className="flex flex-col gap-2.5 sm:flex-row">
                <Button asChild variant="gold" size="lg" className="flex-1">
                  <Link href="/pendekkan">
                    <span>Buat Tautan Pendek</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Link>
                </Button>
                <Button
                  asChild
                  variant="ghost"
                  size="lg"
                  className="border border-white/20 text-white hover:bg-white/10 hover:text-white"
                >
                  <Link href="#layanan">Layanan SOP</Link>
                </Button>
              </div>
            </div>
          </motion.aside>
        </div>
      </section>

      {/* Band 2: Layanan SOP */}
      <section id="layanan" className="mx-auto max-w-6xl scroll-mt-24 space-y-5 px-4 sm:px-6">
        <h2 className="font-heading text-navy-900 text-2xl font-extrabold sm:text-3xl">
          Layanan SOP
        </h2>

        <div className="grid gap-4 md:grid-cols-12">
          {SERVICES.map((service, idx) => (
            <motion.article
              key={service.prefix}
              initial={{ opacity: 0.92, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: 0.03 + idx * 0.03, ease: "easeOut" }}
              className={cn(
                "group border-border bg-surface flex flex-col justify-between gap-4 rounded-2xl border border-l-4 p-5 shadow-[var(--shadow-card)] transition-shadow hover:shadow-[var(--shadow-lift)] sm:p-6",
                service.spanClass,
                service.accentBarClass,
              )}
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "flex size-10 shrink-0 items-center justify-center rounded-[10px] border",
                        service.iconBgClass,
                      )}
                    >
                      <ServiceIcon type={service.icon} />
                    </span>
                    <div>
                      <p className="text-foreground-muted text-xs font-semibold">{service.unit}</p>
                      <h3 className="font-heading text-navy-900 text-xl font-bold">
                        {service.title}
                      </h3>
                    </div>
                  </div>
                  <span className="border-border bg-surface-subtle text-navy-900 shrink-0 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold">
                    {service.prefix}
                  </span>
                </div>

                <p className="text-foreground-muted text-sm">{service.description}</p>
                {service.warning ? (
                  <p className="text-gold-800 text-xs font-semibold">{service.warning}</p>
                ) : null}
              </div>

              <div className="flex justify-end">
                <Button asChild variant="default" size="sm">
                  <Link href={service.href}>
                    <span>{service.ctaLabel}</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </motion.article>
          ))}
        </div>
      </section>
    </div>
  );
}
