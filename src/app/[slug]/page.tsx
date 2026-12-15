import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { after } from "next/server";
import { ArrowLeft, Ban, Clock, Plus } from "lucide-react";
import { PortalShell } from "@/components/layout/portal-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { detectDevice, extractClientIp, hashIp, normalizeReferrer } from "@/lib/ip";
import { logSafeError } from "@/lib/safe-log";
import { findLinkBySlug, recordLinkClick } from "@/modules/shortener/service";
import {
  normalizeSlug,
  resolveRedirectDecision,
  SLUG_PATTERN,
} from "@/modules/shortener/validation";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Tautan Pendek",
  robots: { index: false, follow: false },
};

interface ShortlinkRedirectPageProps {
  params: Promise<{ slug: string }>;
}

function formatDateId(date: Date): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}

export default async function ShortlinkRedirectPage({ params }: ShortlinkRedirectPageProps) {
  const { slug: rawSlug } = await params;
  let decodedSlug: string;
  try {
    decodedSlug = decodeURIComponent(rawSlug);
  } catch {
    notFound();
  }
  const normalized = normalizeSlug(decodedSlug);

  // Reject non-slug probes and missing slugs with real HTTP 404 (renders friendly Indonesian not-found page)
  if (!SLUG_PATTERN.test(normalized)) {
    notFound();
  }

  const link = await findLinkBySlug(normalized);
  const decision = resolveRedirectDecision(link);

  if (decision.status === "not_found") {
    notFound();
  }

  if (decision.status === "redirect") {
    // Capture request metadata BEFORE calling after() (Next.js Server Component rule).
    // Never let a missing IP_HASH_SALT break public 307 shortlink redirects (F-22).
    const reqHeaders = await headers();
    let ipHash: string | null = null;
    try {
      ipHash = hashIp(extractClientIp(reqHeaders));
    } catch {
      console.error("[/[slug]] Click logging skipped: IP_HASH_SALT is not configured properly.");
    }
    const device = detectDevice(reqHeaders.get("user-agent"));
    const referrer = normalizeReferrer(reqHeaders.get("referer"));
    const linkId = decision.link.id;

    if (ipHash) {
      const safeIpHash = ipHash;
      after(async () => {
        try {
          await recordLinkClick({ linkId, device, referrer, ipHash: safeIpHash });
        } catch (err) {
          logSafeError(`[/[slug]] Async click logging failed for link ${linkId}:`, err);
        }
      });
    }

    // Next.js redirect() issues HTTP 307 Temporary Redirect with no-store caching
    redirect(decision.targetUrl);
  }

  const stateConfig =
    decision.status === "inactive"
      ? {
          icon: Ban,
          badge: "NONAKTIF",
          borderClass: "border-t-border-strong",
          iconBoxClass:
            "border-[var(--status-muted-border)] bg-[var(--status-muted-bg)] text-[var(--status-muted-fg)]",
          title: "Tautan ini sedang dinonaktifkan",
          description:
            "Pengurus E-BIO menonaktifkan sementara tautan pendek ini sehingga tidak lagi mengarah ke halaman tujuan.",
          hint: "Jika menurut Anda tautan ini masih diperlukan untuk kegiatan aktif, silakan hubungi Departemen MEDFO E-BIO.",
        }
      : {
          icon: Clock,
          badge: "KEDALUWARSA",
          borderClass: "border-t-gold-400",
          iconBoxClass:
            "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
          title: "Masa aktif tautan telah berakhir",
          description: decision.link.expiresAt
            ? `Tautan pendek ini dijadwalkan berakhir pada ${formatDateId(decision.link.expiresAt)} dan tidak lagi menerima pengalihan.`
            : "Tautan pendek ini sudah melewati batas waktu aktifnya.",
          hint: "Hubungi panitia penyelenggara kegiatan atau buat tautan baru jika acara diperpanjang.",
        };

  const StatusIcon = stateConfig.icon;

  return (
    <PortalShell>
      <div className="mx-auto flex max-w-lg flex-col justify-center px-4 py-14 sm:py-20">
        <Card className={`overflow-hidden border-t-4 ${stateConfig.borderClass}`}>
          <CardHeader className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div
                className={`flex size-11 items-center justify-center rounded-[10px] border ${stateConfig.iconBoxClass}`}
              >
                <StatusIcon className="size-5" aria-hidden="true" />
              </div>
              <span className="border-border bg-surface-subtle text-foreground-muted rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold">
                {stateConfig.badge}
              </span>
            </div>

            <div className="space-y-2">
              <p className="border-navy-200 bg-navy-50 text-navy-900 inline-block max-w-full truncate rounded-md border px-2.5 py-1 font-mono text-xs font-semibold">
                /{normalized}
              </p>
              <h1 className="font-heading text-navy-900 text-2xl font-bold tracking-tight">
                {stateConfig.title}
              </h1>
              <CardDescription>{stateConfig.description}</CardDescription>
            </div>
          </CardHeader>

          <CardContent className="space-y-5">
            <p className="border-border bg-surface-subtle/70 text-foreground-muted rounded-xl border p-3.5 text-sm leading-relaxed">
              {stateConfig.hint}
            </p>

            <div className="flex flex-col gap-2.5 sm:flex-row">
              <Button asChild variant="default" size="lg" className="flex-1">
                <Link href="/">
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>Kembali ke Portal</span>
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="flex-1">
                <Link href="/pendekkan">
                  <Plus className="size-4" aria-hidden="true" />
                  <span>Buat Tautan Baru</span>
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </PortalShell>
  );
}
