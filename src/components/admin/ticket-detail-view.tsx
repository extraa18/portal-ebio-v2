"use client";

import Link from "next/link";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  LoaderCircle,
  Lock,
  MessageSquare,
  RefreshCw,
  Save,
  Send,
  UserCheck,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import { fetchJsonWithFeedback } from "@/lib/client-fetch";
import { useScrollToFeedback } from "@/lib/use-feedback-scroll";
import { cn } from "@/lib/utils";
import type { AdminTicketDetail } from "@/modules/admin/service";
import { formatHumanDateId, formatPhoneForDisplay } from "@/modules/tickets/message-template";
import { getAllowedNextTicketStatuses } from "@/modules/tickets/status";
import type { TicketStatus } from "@/types";

const TICKET_STATUS_LABELS: Record<TicketStatus, string> = {
  baru: "Baru",
  diproses: "Diproses",
  selesai: "Selesai",
  ditolak: "Ditolak",
  dibatalkan: "Dibatalkan",
};

interface TicketDetailViewProps {
  initialDetail: AdminTicketDetail;
  isSuperAdmin: boolean;
}

function formatWibDateTime(iso: string): string {
  return (
    new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .format(new Date(iso))
      .replace(".", ":") + " WIB"
  );
}

export function TicketDetailView({ initialDetail, isSuperAdmin }: TicketDetailViewProps) {
  const [detail, setDetail] = useState<AdminTicketDetail>(initialDetail);
  const [status, setStatus] = useState<TicketStatus>(initialDetail.status);
  const [note, setNote] = useState("");
  const [isPublicNote, setIsPublicNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmRotate, setConfirmRotate] = useState(false);
  const [rotatingToken, setRotatingToken] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [feedbackSeq, setFeedbackSeq] = useState(0);
  const feedbackRef = useScrollToFeedback<HTMLDivElement>(feedbackSeq, { block: "center" });

  function showFeedback(next: { kind: "ok" | "error"; text: string }) {
    setFeedback(next);
    setFeedbackSeq((n) => n + 1);
  }

  const waReplyUrl = detail.requesterContact
    ? `https://wa.me/${detail.requesterContact.replace(/\D/g, "")}?text=${encodeURIComponent(
        `Halo ${detail.requesterName ?? "Kak"}, terkait pengajuan tiket ${detail.code} (${detail.title}) di Portal E-BIO: `,
      )}`
    : null;

  async function patchTicket(payload: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        detail?: AdminTicketDetail;
      }>(
        `/api/admin/tickets/${detail.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
        {
          fallbackErrorMessage: "Gagal menyimpan perubahan tiket.",
          networkErrorMessage: "Koneksi gagal saat menyimpan perubahan.",
        },
      );
      if (!res.ok || !res.data.detail) {
        showFeedback({
          kind: "error",
          text: !res.ok ? res.message : "Gagal menyimpan perubahan tiket.",
        });
        return;
      }
      setDetail(res.data.detail);
      setStatus(res.data.detail.status);
      setNote("");
      showFeedback({ kind: "ok", text: res.data.message ?? "Tiket diperbarui." });
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyTrackingLink() {
    const fullUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}${detail.trackingPath}`
        : detail.trackingPath;
    try {
      await navigator.clipboard.writeText(fullUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      showFeedback({
        kind: "error",
        text: "Browser tidak mengizinkan salin otomatis. Salin tautan dari tombol Halaman Lacak Publik.",
      });
    }
  }

  async function handleRotateTrackingToken() {
    if (rotatingToken) return;
    setRotatingToken(true);
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        detail?: AdminTicketDetail;
      }>(
        `/api/admin/tickets/${detail.id}/rotate-token`,
        { method: "POST" },
        {
          fallbackErrorMessage: "Gagal membuat tautan lacak baru.",
          networkErrorMessage: "Koneksi gagal saat membuat tautan lacak baru.",
        },
      );
      if (!res.ok || !res.data.detail) {
        showFeedback({
          kind: "error",
          text: !res.ok ? res.message : "Gagal membuat tautan lacak baru.",
        });
        return;
      }
      setDetail(res.data.detail);
      setConfirmRotate(false);
      showFeedback({
        kind: "ok",
        text:
          res.data.message ?? "Tautan lacak baru berhasil dibuat. Tautan lama tidak lagi berlaku.",
      });
    } finally {
      setRotatingToken(false);
    }
  }

  const isInventoryTicket = detail.service === "inventaris";
  const allowedStatusOptions: TicketStatus[] = isInventoryTicket
    ? [detail.status]
    : [detail.status, ...getAllowedNextTicketStatuses(detail.status)];
  const inventoryManageHref =
    detail.status === "baru"
      ? "/admin/inventaris?tab=loans&status=pending_approval"
      : "/admin/inventaris?tab=loans";

  function handleSaveUpdate(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void patchTicket({
      ...(!isInventoryTicket ? { status } : {}),
      assignToSelf: !isInventoryTicket && status === "diproses" && !detail.assignedName,
      note: note.trim() || undefined,
      isPublicNote,
    });
  }

  return (
    <div className="space-y-6">
      {feedback ? (
        <div
          ref={feedbackRef}
          tabIndex={-1}
          role={feedback.kind === "error" ? "alert" : "status"}
          aria-live={feedback.kind === "error" ? "assertive" : "polite"}
          className={cn(
            "flex scroll-mt-36 scroll-mb-12 items-start gap-2.5 rounded-xl border p-3.5 text-sm font-medium outline-none focus-visible:outline-2 focus-visible:outline-offset-2",
            feedback.kind === "error"
              ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)] focus-visible:outline-[var(--status-danger-fg)]"
              : "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)] focus-visible:outline-[var(--status-success-fg)]",
          )}
        >
          {feedback.kind === "error" ? (
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      {/* Top Header Card */}
      <Card className="overflow-hidden">
        <div className="bg-navy-900 px-5 py-5 text-white sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="border-gold-400/50 bg-gold-400/15 text-gold-400 rounded-md border px-2.5 py-1 font-mono text-sm font-bold">
                {detail.code}
              </span>
              <StatusBadge status={detail.status} />
              {detail.department ? (
                <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-semibold text-white">
                  {detail.department}
                </span>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopyTrackingLink()}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/25 bg-white/10 px-2.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-white/20"
              >
                {copiedLink ? (
                  <Check className="text-gold-400 size-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="size-3.5" aria-hidden="true" />
                )}
                <span>{copiedLink ? "Tautan tersalin" : "Salin Tautan Lacak"}</span>
              </button>
              <Link
                href={detail.trackingPath}
                target="_blank"
                rel="noopener noreferrer"
                className="text-gold-400 inline-flex items-center gap-1 text-xs font-semibold hover:underline"
              >
                <span>Halaman Lacak Publik</span>
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
          <h1 className="font-heading mt-3 text-xl font-extrabold text-white sm:text-2xl">
            {detail.title}
          </h1>
          <p className="text-navy-200 mt-1 text-xs">
            Masuk {formatWibDateTime(detail.createdAt)}
            {detail.dueDate ? ` · Batas tanggal ${formatHumanDateId(detail.dueDate)}` : ""}
            {detail.assignedName ? ` · Ditangani oleh ${detail.assignedName}` : " · Belum diambil"}
            {" · Kode lacak "}
            <span className="font-mono text-white">{detail.publicTrackingCode}</span>
          </p>
        </div>

        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
          <div className="flex flex-wrap items-center gap-2.5">
            {waReplyUrl ? (
              <Button asChild variant="gold" size="sm">
                <a href={waReplyUrl} target="_blank" rel="noopener noreferrer">
                  <Send className="size-3.5" aria-hidden="true" />
                  <span>Balas via WA ({formatPhoneForDisplay(detail.requesterContact ?? "")})</span>
                  <ExternalLink className="size-3 opacity-80" aria-hidden="true" />
                </a>
              </Button>
            ) : (
              <span className="text-foreground-muted text-xs">
                Kontak peminta tidak tersedia / sudah dianonimkan.
              </span>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void patchTicket({ assignToSelf: true })}
            >
              <UserCheck className="size-3.5" aria-hidden="true" />
              <span>Ambil Alih Tiket</span>
            </Button>

            {isSuperAdmin ? (
              confirmRotate ? (
                <div className="border-gold-400/70 bg-gold-50 flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-1 text-xs">
                  <span className="text-foreground font-semibold">
                    Tautan lama akan nonaktif. Lanjutkan?
                  </span>
                  <Button
                    type="button"
                    variant="default"
                    size="sm"
                    disabled={rotatingToken}
                    onClick={() => void handleRotateTrackingToken()}
                  >
                    {rotatingToken ? (
                      <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="size-3.5" aria-hidden="true" />
                    )}
                    <span>Ya, Buat Baru</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={rotatingToken}
                    onClick={() => setConfirmRotate(false)}
                  >
                    <span>Batal</span>
                  </Button>
                </div>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy || rotatingToken}
                  onClick={() => setConfirmRotate(true)}
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>Buat tautan lacak baru</span>
                </Button>
              )
            ) : null}
          </div>

          {/* Retain Permanently ("Tahan Data") Switch */}
          <label className="border-border bg-surface-subtle/60 flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-1.5 text-xs font-semibold">
            <input
              type="checkbox"
              checked={detail.retainPermanently}
              disabled={busy}
              onChange={(e) => void patchTicket({ retainPermanently: e.target.checked })}
              className="accent-navy-700 size-4"
            />
            <Lock className="text-navy-700 size-3.5" aria-hidden="true" />
            <span>Tahan Data (kecualikan dari retensi otomatis)</span>
          </label>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Submitted Details + Timeline */}
        <div className="space-y-6 lg:col-span-7">
          <Card>
            <CardHeader className="border-border border-b pb-3">
              <CardTitle className="text-base">Rincian Pengajuan</CardTitle>
              {detail.contactAnonymizedAt ? (
                <CardDescription>
                  Kontak pribadi telah dianonimkan otomatis pada{" "}
                  {formatWibDateTime(detail.contactAnonymizedAt)}.
                </CardDescription>
              ) : null}
            </CardHeader>
            <CardContent className="p-4 sm:p-5">
              {detail.fields.length === 0 ? (
                <p className="text-foreground-muted text-sm">Tidak ada rincian tambahan.</p>
              ) : (
                <dl className="divide-border divide-y text-sm">
                  {detail.fields.map((field) => (
                    <div
                      key={field.label}
                      className="grid gap-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-3"
                    >
                      <dt className="text-foreground-muted text-xs font-semibold">{field.label}</dt>
                      <dd className="text-foreground break-words whitespace-pre-wrap sm:col-span-2">
                        {field.isUrl ? (
                          <div className="space-y-1">
                            {field.value.split("\n").map((url) => (
                              <a
                                key={url}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-navy-700 block font-mono text-xs break-all hover:underline"
                              >
                                {url}
                              </a>
                            ))}
                          </div>
                        ) : (
                          field.value
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-border border-b pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <MessageSquare className="text-navy-700 size-4" aria-hidden="true" />
                <span>Riwayat Progres &amp; Catatan ({detail.events.length})</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 sm:p-5">
              <ol className="border-navy-200 relative ml-2 space-y-4 border-l-2 pl-5">
                {detail.events.map((ev) => (
                  <li key={ev.id} className="relative space-y-1">
                    <span
                      aria-hidden="true"
                      className="border-navy-700 bg-surface absolute top-1 -left-[27px] size-3 rounded-full border-2"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      {ev.toStatus ? <StatusBadge status={ev.toStatus} /> : null}
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold",
                          ev.isPublic
                            ? "border-navy-200 bg-navy-50 text-navy-900"
                            : "border-gold-400 bg-gold-50 text-gold-800",
                        )}
                      >
                        {ev.isPublic ? (
                          <>
                            <Eye className="size-2.5" aria-hidden="true" />
                            Publik
                          </>
                        ) : (
                          <>
                            <EyeOff className="size-2.5" aria-hidden="true" />
                            Internal
                          </>
                        )}
                      </span>
                      <span className="text-foreground-muted font-mono text-[11px]">
                        {formatWibDateTime(ev.createdAt)}
                      </span>
                    </div>
                    {ev.note ? (
                      <p className="text-foreground text-sm leading-relaxed break-words">
                        {ev.note}
                      </p>
                    ) : null}
                    <p className="text-foreground-muted text-xs">Oleh: {ev.actorName}</p>
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>

        {/* Right: Update Status & Notes Panel */}
        <div className="lg:col-span-5">
          <Card className="sticky top-28">
            <CardHeader className="border-border border-b pb-3">
              <CardTitle className="text-base">Perbarui Status &amp; Catatan</CardTitle>
              <CardDescription>
                Perubahan status langsung terlihat di halaman pelacakan publik peminta.
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4 sm:p-5">
              <form onSubmit={handleSaveUpdate} className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="detail-status"
                    className="text-foreground block text-xs font-semibold"
                  >
                    Status Tiket
                  </label>
                  {isInventoryTicket ? (
                    <div className="border-border bg-surface-subtle/60 space-y-2 rounded-xl border p-3 text-xs">
                      <p className="text-foreground font-semibold">
                        Status saat ini: {TICKET_STATUS_LABELS[detail.status]} (dikunci di menu
                        Tiket)
                      </p>
                      <p className="text-foreground-muted">
                        Status tiket inventaris hanya diubah melalui Admin &gt; Inventaris agar stok
                        dan data peminjaman tetap sinkron.
                      </p>
                      <Link
                        href={inventoryManageHref}
                        className="text-navy-700 inline-flex items-center gap-1 font-bold hover:underline"
                      >
                        <span>Kelola di Admin &gt; Inventaris</span>
                        <ExternalLink className="size-3.5" aria-hidden="true" />
                      </Link>
                    </div>
                  ) : (
                    <select
                      id="detail-status"
                      value={status}
                      onChange={(e) => setStatus(e.target.value as TicketStatus)}
                      disabled={allowedStatusOptions.length <= 1}
                      className="border-border-strong bg-surface text-foreground flex min-h-11 w-full rounded-[10px] border px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {allowedStatusOptions.map((opt) => (
                        <option key={opt} value={opt}>
                          {TICKET_STATUS_LABELS[opt]}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="detail-note"
                    className="text-foreground block text-xs font-semibold"
                  >
                    Catatan Progres / Catatan Internal
                  </label>
                  <Textarea
                    id="detail-note"
                    placeholder="Contoh: Draft surat sudah dikirim ke WA PJ untuk dicek, atau catatan internal untuk sesama pengurus..."
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={600}
                    className="min-h-24"
                  />
                </div>

                <label className="border-border bg-surface-subtle/60 flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-xs">
                  <input
                    type="checkbox"
                    checked={isPublicNote}
                    onChange={(e) => setIsPublicNote(e.target.checked)}
                    className="accent-navy-700 mt-0.5 size-4 shrink-0"
                  />
                  <span>
                    <strong className="text-navy-900 block">
                      Tampilkan catatan ini di halaman lacak publik
                    </strong>
                    <span className="text-foreground-muted">
                      Biarkan tidak tercentang untuk catatan internal khusus pengurus.
                    </span>
                  </span>
                </label>

                <Button
                  type="submit"
                  variant="default"
                  size="lg"
                  disabled={busy}
                  aria-busy={busy}
                  className="w-full"
                >
                  {busy ? (
                    <>
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      <span>Mengirim…</span>
                    </>
                  ) : (
                    <>
                      <Save className="size-4" aria-hidden="true" />
                      <span>Simpan Perubahan</span>
                    </>
                  )}
                </Button>
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
