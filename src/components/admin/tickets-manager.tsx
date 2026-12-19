"use client";

import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  LoaderCircle,
  Lock,
  Search,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { CsvExportButton } from "@/components/admin/csv-export-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { fetchJsonWithFeedback } from "@/lib/client-fetch";
import { useScrollToFeedback } from "@/lib/use-feedback-scroll";
import { cn } from "@/lib/utils";
import type { AdminTicketListItem } from "@/modules/admin/service";
import { formatHumanDateId } from "@/modules/tickets/message-template";
import type { ServiceType, TicketStatus } from "@/types";

interface TicketsManagerProps {
  initialTickets: AdminTicketListItem[];
  initialTotalCount: number;
  departments: string[];
  initialStatus?: string;
  initialService?: string;
}

const SERVICE_LABELS: Record<ServiceType, string> = {
  surat: "Surat (SRT)",
  desain: "Desain (DSN)",
  konsul: "Konsul (KSL)",
  inventaris: "Inventaris (INV)",
};

function formatWibDate(iso: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .format(new Date(iso))
    .replace(".", ":");
}

const PAGE_SIZE = 100;

export function TicketsManager({
  initialTickets,
  initialTotalCount,
  departments,
  initialStatus = "all",
  initialService = "all",
}: TicketsManagerProps) {
  const [tickets, setTickets] = useState<AdminTicketListItem[]>(initialTickets);
  const [totalCount, setTotalCount] = useState<number>(initialTotalCount);
  const [service, setService] = useState(initialService);
  const [status, setStatus] = useState(initialStatus);
  const [department, setDepartment] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [query, setQuery] = useState("");

  const [loadingList, setLoadingList] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [exportWarning, setExportWarning] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [feedbackSeq, setFeedbackSeq] = useState(0);
  const feedbackRef = useScrollToFeedback<HTMLDivElement>(feedbackSeq, { block: "center" });
  const hasMountedRef = useRef(false);

  function showFeedback(next: { kind: "ok" | "error"; text: string }) {
    setFeedback(next);
    setFeedbackSeq((n) => n + 1);
  }

  function buildFilterParams(offset = 0) {
    const qs = new URLSearchParams();
    if (service !== "all") qs.set("service", service);
    if (status !== "all") qs.set("status", status);
    if (department !== "all") qs.set("department", department);
    if (fromDate) qs.set("from", fromDate);
    if (toDate) qs.set("to", toDate);
    if (query.trim()) qs.set("q", query.trim());
    qs.set("limit", String(PAGE_SIZE));
    if (offset > 0) qs.set("offset", String(offset));
    return qs;
  }

  useEffect(() => {
    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setLoadingList(true);
      try {
        const qs = new URLSearchParams();
        if (service !== "all") qs.set("service", service);
        if (status !== "all") qs.set("status", status);
        if (department !== "all") qs.set("department", department);
        if (fromDate) qs.set("from", fromDate);
        if (toDate) qs.set("to", toDate);
        if (query.trim()) qs.set("q", query.trim());
        qs.set("limit", String(PAGE_SIZE));

        const res = await fetch(`/api/admin/tickets?${qs.toString()}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as {
          ok?: boolean;
          tickets?: AdminTicketListItem[];
          totalCount?: number;
        };
        if (res.ok && data.ok && Array.isArray(data.tickets)) {
          setTickets(data.tickets);
          setTotalCount(
            typeof data.totalCount === "number" ? data.totalCount : data.tickets.length,
          );
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== "AbortError") {
          showFeedback({ kind: "error", text: "Gagal memuat daftar tiket dari server." });
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoadingList(false);
        }
      }
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [service, status, department, fromDate, toDate, query]);

  async function handleLoadMore() {
    setLoadingMore(true);
    try {
      const qs = buildFilterParams(tickets.length);
      const res = await fetch(`/api/admin/tickets?${qs.toString()}`);
      const data = (await res.json()) as {
        ok?: boolean;
        tickets?: AdminTicketListItem[];
        totalCount?: number;
      };
      if (res.ok && data.ok && Array.isArray(data.tickets)) {
        setTickets((prev) => {
          const seen = new Set(prev.map((item) => item.id));
          const merged = [...prev];
          for (const row of data.tickets!) {
            if (!seen.has(row.id)) merged.push(row);
          }
          return merged;
        });
        if (typeof data.totalCount === "number") {
          setTotalCount(data.totalCount);
        }
      }
    } catch {
      showFeedback({ kind: "error", text: "Gagal memuat halaman tiket berikutnya." });
    } finally {
      setLoadingMore(false);
    }
  }

  const filtered = tickets;

  async function handleQuickAction(ticket: AdminTicketListItem, nextStatus: TicketStatus) {
    if (busyId !== null) return;
    setBusyId(ticket.id);
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        detail?: {
          status: TicketStatus;
          assignedName: string | null;
          completedAt: string | null;
        };
      }>(
        `/api/admin/tickets/${ticket.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: nextStatus,
            assignToSelf: nextStatus === "diproses",
          }),
        },
        {
          fallbackErrorMessage: "Gagal mengubah status tiket.",
          networkErrorMessage: "Koneksi gagal saat memperbarui tiket.",
        },
      );
      if (!res.ok) {
        showFeedback({ kind: "error", text: res.message });
        return;
      }

      setTickets((prev) =>
        prev.map((item) =>
          item.id === ticket.id
            ? {
                ...item,
                status: res.data.detail?.status ?? nextStatus,
                assignedName: res.data.detail?.assignedName ?? item.assignedName,
                completedAt: res.data.detail?.completedAt ?? item.completedAt,
              }
            : item,
        ),
      );
      showFeedback({
        kind: "ok",
        text: res.data.message ?? `Tiket ${ticket.code} diperbarui.`,
      });
    } finally {
      setBusyId(null);
    }
  }

  const csvUrl = useMemo(() => {
    const qs = new URLSearchParams();
    if (service !== "all") qs.set("service", service);
    if (status !== "all") qs.set("status", status);
    if (department !== "all") qs.set("department", department);
    if (fromDate) qs.set("from", fromDate);
    if (toDate) qs.set("to", toDate);
    if (query.trim()) qs.set("q", query.trim());
    const str = qs.toString();
    return `/api/admin/export/tickets${str ? `?${str}` : ""}`;
  }, [service, status, department, fromDate, toDate, query]);

  return (
    <div className="space-y-5">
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

      <Card>
        <CardHeader className="border-border space-y-4 border-b pb-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative w-full sm:max-w-sm">
              <Search
                className="text-foreground-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                aria-hidden="true"
              />
              <Input
                id="admin-ticket-search"
                name="ticketSearch"
                type="search"
                placeholder="Cari kode (SRT/DSN/KSL/INV), judul, PJ..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="pl-9"
              />
            </div>

            <CsvExportButton
              href={csvUrl}
              label={`Ekspor CSV (${totalCount})`}
              fallbackFilename="rekap-tiket-ebio.csv"
              variant="outline"
              size="sm"
              onWarning={setExportWarning}
              onError={(msg) => {
                if (msg) showFeedback({ kind: "error", text: msg });
              }}
            />
          </div>

          {exportWarning ? (
            <div
              role="alert"
              className="border-gold-400 bg-gold-50 text-foreground flex items-start gap-2.5 rounded-xl border p-3 text-xs leading-relaxed font-medium"
            >
              <AlertTriangle className="text-gold-800 mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <p>{exportWarning}</p>
            </div>
          ) : null}

          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
            <select
              aria-label="Filter layanan"
              value={service}
              onChange={(e) => setService(e.target.value)}
              className="border-border-strong bg-surface text-foreground min-h-10 rounded-[10px] border px-3 text-xs font-semibold"
            >
              <option value="all">Semua Layanan</option>
              <option value="surat">Permintaan Surat (SRT)</option>
              <option value="desain">Request Desain (DSN)</option>
              <option value="konsul">Konsul Desain (KSL)</option>
              <option value="inventaris">Inventaris (INV)</option>
            </select>

            <select
              aria-label="Filter status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="border-border-strong bg-surface text-foreground min-h-10 rounded-[10px] border px-3 text-xs font-semibold"
            >
              <option value="all">Semua Status</option>
              <option value="baru">Baru</option>
              <option value="diproses">Diproses</option>
              <option value="selesai">Selesai</option>
              <option value="ditolak">Ditolak</option>
              <option value="dibatalkan">Dibatalkan</option>
            </select>

            <select
              aria-label="Filter departemen"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="border-border-strong bg-surface text-foreground min-h-10 rounded-[10px] border px-3 text-xs font-semibold"
            >
              <option value="all">Semua Departemen</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>

            <Input
              aria-label="Dari tanggal"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="min-h-10 text-xs"
            />
            <Input
              aria-label="Sampai tanggal"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="min-h-10 text-xs"
            />
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-5">
          {loadingList ? (
            <div className="text-foreground-muted flex items-center justify-center gap-2 py-8 text-sm">
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              <span>Memuat tiket...</span>
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-foreground-muted py-8 text-center text-sm">
              Tidak ada tiket yang cocok dengan filter ini.
            </p>
          ) : (
            <div className="space-y-3">
              <p className="text-foreground-muted text-xs">
                Menampilkan <strong>{filtered.length}</strong> dari <strong>{totalCount}</strong>{" "}
                tiket cocok.
              </p>
              {filtered.map((t) => (
                <article
                  key={t.id}
                  className="border-border bg-surface flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/admin/tiket/${t.id}`}
                        className="border-navy-200 bg-navy-50 text-navy-900 hover:border-navy-700 rounded border px-2 py-0.5 font-mono text-xs font-bold"
                      >
                        {t.code}
                      </Link>
                      <StatusBadge status={t.status} />
                      <span className="text-foreground-muted text-xs font-medium">
                        {SERVICE_LABELS[t.service]}
                      </span>
                      {t.department ? (
                        <span className="border-border bg-surface-subtle rounded border px-1.5 py-0.5 text-[11px] font-semibold">
                          {t.department}
                        </span>
                      ) : null}
                      {t.retainPermanently ? (
                        <span className="border-gold-400 bg-gold-50 text-gold-800 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold">
                          <Lock className="size-2.5" aria-hidden="true" />
                          Tahan data
                        </span>
                      ) : null}
                    </div>
                    <h2 className="text-navy-900 text-sm font-bold break-words">
                      <Link href={`/admin/tiket/${t.id}`} className="hover:underline">
                        {t.title}
                      </Link>
                    </h2>
                    <p className="text-foreground-muted text-xs">
                      PJ:{" "}
                      <strong className="text-foreground">
                        {t.requesterName ?? "(dianonimkan)"}
                      </strong>
                      {" · "}Masuk {formatWibDate(t.createdAt)} WIB
                      {t.dueDate ? ` · Batas ${formatHumanDateId(t.dueDate)}` : ""}
                      {t.assignedName ? ` · Ditangani ${t.assignedName}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {t.status === "baru" ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busyId === t.id}
                        onClick={() => handleQuickAction(t, "diproses")}
                      >
                        {busyId === t.id ? (
                          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : null}
                        <span>Ambil</span>
                      </Button>
                    ) : null}

                    {t.status === "baru" || t.status === "diproses" ? (
                      <Button
                        type="button"
                        variant="default"
                        size="sm"
                        disabled={busyId === t.id}
                        onClick={() => handleQuickAction(t, "selesai")}
                      >
                        <span>Selesai</span>
                      </Button>
                    ) : null}

                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/admin/tiket/${t.id}`}>
                        <span>Detail</span>
                        <ArrowRight className="size-3.5" aria-hidden="true" />
                      </Link>
                    </Button>
                  </div>
                </article>
              ))}

              {filtered.length < totalCount ? (
                <div className="flex justify-center pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={loadingMore}
                    onClick={() => void handleLoadMore()}
                  >
                    {loadingMore ? (
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                    ) : null}
                    <span>
                      Muat Lebih Banyak ({filtered.length}/{totalCount})
                    </span>
                  </Button>
                </div>
              ) : null}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
