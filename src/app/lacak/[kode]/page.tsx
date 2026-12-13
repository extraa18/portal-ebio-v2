import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Clock,
  FileSearch,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import { QuickTrackBar } from "@/components/home/quick-track-bar";
import { PortalShell } from "@/components/layout/portal-shell";
import { CopyUrlButton } from "@/components/shortener/copy-url-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { safeDecodeURIComponent } from "@/lib/date-utils";
import { formatHumanDateId } from "@/modules/tickets/message-template";
import { getPublicTicketByCode } from "@/modules/tickets/service";
import type { ServiceType } from "@/types";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Lacak Status Tiket",
  description: "Pelacakan publik status pengajuan layanan E-BIO PENS tanpa login.",
};

const SERVICE_META: Record<ServiceType, { label: string; unit: string }> = {
  surat: { label: "Permintaan Surat", unit: "Sekretaris E-BIO" },
  desain: { label: "Request Desain", unit: "Departemen MEDFO" },
  konsul: { label: "Konsul Desain", unit: "Departemen MEDFO" },
  inventaris: { label: "Peminjaman Inventaris", unit: "PJ Inventaris E-BIO" },
};

function formatWibTimestamp(date: Date): string {
  const formatted = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  return `${formatted.replace(".", ":")} WIB`;
}

interface TrackTicketPageProps {
  params: Promise<{ kode: string }>;
}

export default async function TrackTicketPage({ params }: TrackTicketPageProps) {
  const { kode } = await params;
  const decoded = safeDecodeURIComponent(kode);
  const normalizedCode = decoded ? decoded.trim().toUpperCase() : "";
  const ticket = normalizedCode ? await getPublicTicketByCode(normalizedCode) : null;

  if (!ticket) {
    return (
      <PortalShell>
        <div className="mx-auto max-w-xl space-y-6 px-4 py-10 sm:py-16">
          <Link
            href="/"
            className="text-foreground-muted hover:text-navy-700 inline-flex items-center gap-1.5 text-sm font-medium transition-colors"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Kembali ke Beranda</span>
          </Link>

          <Card className="shadow-[var(--shadow-card)]">
            <CardHeader className="space-y-3">
              <div className="flex items-center gap-3">
                <span className="border-border bg-surface-subtle text-navy-700 flex size-11 shrink-0 items-center justify-center rounded-xl border">
                  <FileSearch className="size-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="text-foreground-muted font-mono text-xs font-semibold uppercase">
                    Kode: {normalizedCode || "-"}
                  </p>
                  <h1 className="font-heading text-navy-900 text-2xl font-bold tracking-tight">
                    Tiket tidak ditemukan
                  </h1>
                </div>
              </div>
              <CardDescription>
                Pastikan penulisan kode tiket sudah benar (contoh:{" "}
                <span className="text-foreground font-mono">SRT-0001</span>). Tiket yang sudah
                dihapus atau belum selesai dikirim tidak akan muncul di sini.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="border-border bg-background rounded-xl border p-4">
                <QuickTrackBar />
              </div>
              <div className="flex flex-wrap gap-2.5">
                <Button asChild variant="default">
                  <Link href="/sop/surat">Ajukan Permintaan Surat</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/">Kembali ke Beranda</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </PortalShell>
    );
  }

  const serviceInfo = SERVICE_META[ticket.service];

  return (
    <PortalShell>
      <div className="mx-auto max-w-2xl space-y-6 px-4 py-8 sm:px-6 sm:py-12">
        <Link
          href="/"
          className="text-foreground-muted hover:text-navy-700 inline-flex items-center gap-1.5 text-sm font-medium transition-colors"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Kembali ke Beranda</span>
        </Link>

        {/* Ticket Overview Card */}
        <Card className="overflow-hidden shadow-[var(--shadow-card)]">
          <div className="bg-navy-900 px-5 py-5 text-white sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="border-gold-400/50 bg-gold-400/15 text-gold-400 rounded-md border px-2.5 py-1 font-mono text-sm font-bold">
                  {ticket.code}
                </span>
                <CopyUrlButton
                  value={ticket.code}
                  label="Salin"
                  copiedLabel="Tersalin"
                  variant="ghost"
                  size="sm"
                  className="border border-white/20 text-white hover:bg-white/10 hover:text-white"
                />
              </div>
              <StatusBadge status={ticket.status} />
            </div>

            <div className="mt-4 space-y-1">
              <p className="text-navy-200 font-mono text-xs font-semibold tracking-wider uppercase">
                {serviceInfo.label} · {serviceInfo.unit}
              </p>
              <h1 className="font-heading text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
                {ticket.title}
              </h1>
            </div>
          </div>

          <CardContent className="space-y-6 p-5 sm:p-6">
            {/* Key Public Metadata */}
            <dl className="border-border bg-surface-subtle/60 grid gap-4 rounded-xl border p-4 text-sm sm:grid-cols-2">
              {ticket.department ? (
                <div>
                  <dt className="text-foreground-muted text-xs font-medium">Departemen Pengaju</dt>
                  <dd className="text-navy-900 mt-0.5 font-semibold">{ticket.department}</dd>
                </div>
              ) : null}

              {ticket.dueDate ? (
                <div>
                  <dt className="text-foreground-muted text-xs font-medium">Batas Tanggal</dt>
                  <dd className="text-navy-900 mt-0.5 inline-flex items-center gap-1.5 font-semibold">
                    <CalendarDays className="text-navy-700 size-3.5" aria-hidden="true" />
                    <span>{formatHumanDateId(ticket.dueDate)}</span>
                  </dd>
                </div>
              ) : null}

              <div>
                <dt className="text-foreground-muted text-xs font-medium">Penanggung Jawab CP</dt>
                <dd className="text-navy-900 mt-0.5 inline-flex items-center gap-1.5 font-semibold">
                  <UserCheck className="text-navy-700 size-3.5" aria-hidden="true" />
                  <span>
                    {ticket.assignedName
                      ? `Ditangani oleh ${ticket.assignedName}`
                      : "Menunggu diambil pengurus"}
                  </span>
                </dd>
              </div>

              <div>
                <dt className="text-foreground-muted text-xs font-medium">Terakhir Diperbarui</dt>
                <dd className="text-navy-900 mt-0.5 inline-flex items-center gap-1.5 font-semibold">
                  <Clock className="text-navy-700 size-3.5" aria-hidden="true" />
                  <span>{formatWibTimestamp(ticket.updatedAt)}</span>
                </dd>
              </div>

              {ticket.publicHighlights
                .filter((item) => item.label !== "Departemen")
                .map((item) => (
                  <div key={item.label}>
                    <dt className="text-foreground-muted text-xs font-medium">{item.label}</dt>
                    <dd className="text-navy-900 mt-0.5 font-semibold">{item.value}</dd>
                  </div>
                ))}
            </dl>

            {/* Public Chronological Progress Timeline */}
            <section aria-labelledby="timeline-heading" className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 id="timeline-heading" className="font-heading text-navy-900 text-lg font-bold">
                  Riwayat Progres
                </h2>
                <span className="text-foreground-muted font-mono text-xs">
                  {ticket.events.length} catatan
                </span>
              </div>

              {ticket.events.length === 0 ? (
                <p className="text-foreground-muted text-sm">
                  Belum ada catatan progres yang ditampilkan.
                </p>
              ) : (
                <ol className="border-navy-200 relative ml-2.5 space-y-5 border-l-2 pl-5">
                  {ticket.events.map((event, idx) => {
                    const isLatest = idx === ticket.events.length - 1;
                    return (
                      <li key={event.id} className="relative">
                        <span
                          aria-hidden="true"
                          className={
                            isLatest
                              ? "border-navy-700 bg-navy-700 absolute top-0.5 -left-[29px] flex size-4 items-center justify-center rounded-full border-2 text-white"
                              : "border-navy-400 bg-surface absolute top-1 -left-[27px] size-3 rounded-full border-2"
                          }
                        >
                          {isLatest ? <CheckCircle2 className="size-2.5" /> : null}
                        </span>

                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            {event.toStatus ? <StatusBadge status={event.toStatus} /> : null}
                            <span className="text-foreground-muted font-mono text-[11px]">
                              {formatWibTimestamp(event.createdAt)}
                            </span>
                          </div>
                          {event.note ? (
                            <p className="text-foreground text-sm leading-relaxed">{event.note}</p>
                          ) : null}
                          <p className="text-foreground-muted text-xs">
                            Oleh:{" "}
                            <span className="text-foreground font-medium">{event.actorName}</span>
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </section>

            {/* Privacy Assurance Notice */}
            <div className="border-border bg-surface-subtle/50 text-foreground-muted flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed">
              <ShieldCheck className="text-navy-700 mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>
                Demi privasi, nama peminta, NRP, nomor WhatsApp, dan catatan internal pengurus tidak
                ditampilkan di halaman pelacakan publik.
              </p>
            </div>
          </CardContent>
        </Card>

        {/* Quick Track Another Code */}
        <div className="border-border bg-surface rounded-2xl border p-4 sm:p-5">
          <QuickTrackBar />
        </div>
      </div>
    </PortalShell>
  );
}
