"use client";

import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  LoaderCircle,
  Lock,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import type { AdminTicketListItem } from "@/modules/admin/service";
import { formatHumanDateId } from "@/modules/tickets/message-template";
import type { ServiceType, TicketStatus } from "@/types";

interface TicketsManagerProps {
  initialTickets: AdminTicketListItem[];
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

export function TicketsManager({
  initialTickets,
  departments,
  initialStatus = "all",
  initialService = "all",
}: TicketsManagerProps) {
  const [tickets, setTickets] = useState<AdminTicketListItem[]>(initialTickets);
  const [service, setService] = useState(initialService);
  const [status, setStatus] = useState(initialStatus);
  const [department, setDepartment] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [query, setQuery] = useState("");

  const [busyId, setBusyId] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return tickets.filter((t) => {
      if (service !== "all" && t.service !== service) return false;
      if (status !== "all" && t.status !== status) return false;
      if (department !== "all" && t.department !== department) return false;
      if (fromDate && t.createdAt.slice(0, 10) < fromDate) return false;
      if (toDate && t.createdAt.slice(0, 10) > toDate) return false;
      if (q) {
        const hay = [
          t.code,
          t.title,
          t.department ?? "",
          t.requesterName ?? "",
          t.assignedName ?? "",
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [tickets, service, status, department, fromDate, toDate, query]);

  async function handleQuickAction(ticket: AdminTicketListItem, nextStatus: TicketStatus) {
    setBusyId(ticket.id);
    setFeedback(null);
    try {
      const res = await fetch(`/api/admin/tickets/${ticket.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          status: nextStatus,
          assignToSelf: nextStatus === "diproses",
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        detail?: {
          status: TicketStatus;
          assignedName: string | null;
          completedAt: string | null;
        };
      };
      if (!res.ok || !data.ok) {
        setFeedback({ kind: "error", text: data.message ?? "Gagal mengubah status tiket." });
        return;
      }

      setTickets((prev) =>
        prev.map((item) =>
          item.id === ticket.id
            ? {
                ...item,
                status: data.detail?.status ?? nextStatus,
                assignedName: data.detail?.assignedName ?? item.assignedName,
                completedAt: data.detail?.completedAt ?? item.completedAt,
              }
            : item,
        ),
      );
      setFeedback({
        kind: "ok",
        text: data.message ?? `Tiket ${ticket.code} diperbarui.`,
      });
    } catch {
      setFeedback({ kind: "error", text: "Koneksi gagal saat memperbarui tiket." });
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
    const str = qs.toString();
    return `/api/admin/export/tickets${str ? `?${str}` : ""}`;
  }, [service, status, department, fromDate, toDate]);

  return (
    <div className="space-y-5">
      {feedback ? (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          className={cn(
            "flex items-start gap-2.5 rounded-xl border p-3.5 text-sm font-medium",
            feedback.kind === "error"
              ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]"
              : "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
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

            <Button asChild variant="outline" size="sm">
              <a href={csvUrl} download>
                <Download className="size-4" aria-hidden="true" />
                <span>Ekspor CSV ({filtered.length})</span>
              </a>
            </Button>
          </div>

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
          {filtered.length === 0 ? (
            <p className="text-foreground-muted py-8 text-center text-sm">
              Tidak ada tiket yang cocok dengan filter ini.
            </p>
          ) : (
            <div className="space-y-3">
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
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
