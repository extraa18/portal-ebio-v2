"use client";

import { AlertTriangle, Download, FileSpreadsheet, LoaderCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

interface CsvExportButtonProps {
  href: string;
  label: string;
  fallbackFilename: string;
  variant?: "default" | "gold" | "outline" | "ghost";
  size?: "sm" | "default" | "lg";
  icon?: "download" | "spreadsheet";
  onWarning?: (warning: string | null) => void;
  onError?: (error: string | null) => void;
}

function parseFilenameFromHeader(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const match = /filename="([^"]+)"/i.exec(disposition);
  return match?.[1] || fallback;
}

export function CsvExportButton({
  href,
  label,
  fallbackFilename,
  variant = "outline",
  size = "sm",
  icon = "download",
  onWarning,
  onError,
}: CsvExportButtonProps) {
  const [busy, setBusy] = useState(false);

  async function handleDownload() {
    setBusy(true);
    onWarning?.(null);
    onError?.(null);
    try {
      const res = await fetch(href, { method: "GET", credentials: "same-origin" });
      if (!res.ok) {
        onError?.("Gagal mengunduh file CSV. Pastikan sesi admin masih aktif.");
        return;
      }

      const truncated = res.headers.get("x-export-truncated") === "true";
      const warning = res.headers.get("x-export-warning");
      if (truncated) {
        const returned = res.headers.get("x-export-returned-rows") ?? "?";
        const total = res.headers.get("x-export-total-rows") ?? "?";
        onWarning?.(
          warning ??
            `Ekspor CSV terpotong: menampilkan ${returned} dari ${total} data. Persempit rentang tanggal atau filter agar seluruh data terekspor.`,
        );
      }

      const blob = await res.blob();
      const filename = parseFilenameFromHeader(
        res.headers.get("content-disposition"),
        fallbackFilename,
      );
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      onError?.("Koneksi gagal saat mengunduh CSV.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      disabled={busy}
      onClick={() => void handleDownload()}
    >
      {busy ? (
        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      ) : icon === "spreadsheet" ? (
        <FileSpreadsheet className="size-4" aria-hidden="true" />
      ) : (
        <Download className="size-4" aria-hidden="true" />
      )}
      <span>{label}</span>
    </Button>
  );
}

export function ExportActionsBar({
  totalTicketsAllTime,
  showConfigBackup = false,
}: {
  totalTicketsAllTime?: number;
  showConfigBackup?: boolean;
}) {
  const [warning, setWarning] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2.5">
        <CsvExportButton
          href="/api/admin/export/tickets"
          label="Unduh Rekap Tiket (CSV)"
          fallbackFilename="rekap-tiket-ebio.csv"
          variant="gold"
          size="default"
          icon="download"
          onWarning={setWarning}
          onError={setError}
        />
        <CsvExportButton
          href="/api/admin/export/loans"
          label="Unduh Rekap Inventaris (CSV)"
          fallbackFilename="rekap-inventaris-ebio.csv"
          variant="outline"
          size="default"
          icon="spreadsheet"
          onWarning={setWarning}
          onError={setError}
        />
        {showConfigBackup ? (
          <Button asChild variant="outline" size="default">
            <a href="/api/admin/export/config" download>
              <Download className="size-4" aria-hidden="true" />
              <span>Cadangkan Pengaturan &amp; Shortlink (JSON)</span>
            </a>
          </Button>
        ) : null}
      </div>

      {typeof totalTicketsAllTime === "number" && totalTicketsAllTime > 5_000 && !warning ? (
        <div
          role="status"
          className="border-gold-400 bg-gold-50 text-foreground flex items-start gap-2.5 rounded-xl border p-3 text-xs leading-relaxed"
        >
          <AlertTriangle className="text-gold-800 mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Total arsip tiket ({totalTicketsAllTime}) melebihi batas satu kali unduhan (5.000
            baris). Gunakan filter tanggal di menu <strong>Tiket</strong> untuk mengunduh per
            periode agar tidak terpotong.
          </p>
        </div>
      ) : null}

      {warning ? (
        <div
          role="alert"
          className="border-gold-400 bg-gold-50 text-foreground flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed font-medium"
        >
          <AlertTriangle className="text-gold-800 mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>{warning}</p>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3.5 text-xs font-medium text-[var(--status-danger-fg)]"
        >
          {error}
        </div>
      ) : null}
    </div>
  );
}
