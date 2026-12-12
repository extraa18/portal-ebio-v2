import { BarChart3, Box, Clock, Download, FileSpreadsheet, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { MonthlyRecapData } from "@/modules/admin/service";

const MONTH_NAMES_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  return `${MONTH_NAMES_ID[m - 1] ?? m} ${y}`;
}

function formatAvgDuration(hours: number | null): string {
  if (hours === null) return "Belum ada data";
  if (hours < 24) return `${hours.toFixed(1)} jam`;
  const days = hours / 24;
  return `${days.toFixed(1)} hari`;
}

export function AnalyticsRecapView({ recap }: { recap: MonthlyRecapData }) {
  const maxMonthly = Math.max(1, ...recap.months.map((m) => m.total));
  const completionRate =
    recap.totalTicketsAllTime > 0
      ? Math.round((recap.totalCompletedAllTime / recap.totalTicketsAllTime) * 100)
      : 0;

  return (
    <div className="space-y-6">
      {/* Export Actions */}
      <div className="flex flex-wrap gap-2.5">
        <Button asChild variant="gold" size="default">
          <a href="/api/admin/export/tickets" download>
            <Download className="size-4" aria-hidden="true" />
            <span>Unduh Rekap Tiket (CSV)</span>
          </a>
        </Button>
        <Button asChild variant="outline" size="default">
          <a href="/api/admin/export/loans" download>
            <FileSpreadsheet className="size-4" aria-hidden="true" />
            <span>Unduh Rekap Inventaris (CSV)</span>
          </a>
        </Button>
      </div>

      {/* Top KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs font-semibold">
              <span>Total Pengajuan Tercatat</span>
              <BarChart3 className="text-navy-700 size-4" aria-hidden="true" />
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="font-heading text-navy-900 text-3xl font-extrabold">
              {recap.totalTicketsAllTime}
            </p>
            <p className="text-foreground-muted mt-1 text-xs">
              Termasuk tiket yang kontaknya sudah dianonimkan
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs font-semibold">
              <span>Tingkat Penyelesaian</span>
              <Users className="text-navy-700 size-4" aria-hidden="true" />
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="font-heading text-navy-900 text-3xl font-extrabold">{completionRate}%</p>
            <p className="text-foreground-muted mt-1 text-xs">
              {recap.totalCompletedAllTime} dari {recap.totalTicketsAllTime} tiket selesai
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardDescription className="flex items-center justify-between text-xs font-semibold">
              <span>Rata-rata Waktu Selesai</span>
              <Clock className="text-navy-700 size-4" aria-hidden="true" />
            </CardDescription>
          </CardHeader>
          <CardContent>
            <p className="font-heading text-navy-900 text-3xl font-extrabold">
              {formatAvgDuration(recap.avgCompletionHours)}
            </p>
            <p className="text-foreground-muted mt-1 text-xs">Dari tiket masuk sampai tuntas</p>
          </CardContent>
        </Card>
      </div>

      {/* Monthly Bar Visual + Table */}
      <Card>
        <CardHeader className="border-border border-b pb-4">
          <CardTitle className="text-base">Volume Tiket 6 Bulan Terakhir</CardTitle>
          <CardDescription>Rincian bulanan untuk laporan pertanggungjawaban (LPJ).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6 p-5">
          {/* Lightweight accessible bar chart */}
          <div className="grid grid-cols-6 items-end gap-2 pt-2 sm:gap-4" aria-hidden="true">
            {recap.months.map((m) => {
              const pct = Math.max(6, Math.round((m.total / maxMonthly) * 100));
              return (
                <div key={m.month} className="flex flex-col items-center gap-1.5">
                  <span className="text-navy-900 font-mono text-xs font-bold">{m.total}</span>
                  <div className="bg-surface-subtle flex h-32 w-full items-end overflow-hidden rounded-t-lg p-0.5">
                    <div
                      className="bg-navy-700 w-full rounded-t-md transition-all"
                      style={{ height: `${m.total === 0 ? 4 : pct}%` }}
                    />
                  </div>
                  <span className="text-foreground-muted text-center font-mono text-[10px]">
                    {formatMonthLabel(m.month)}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-border text-foreground-muted border-b">
                  <th className="py-2 pr-3 font-semibold">Bulan</th>
                  <th className="px-2 py-2 font-mono font-semibold">SRT</th>
                  <th className="px-2 py-2 font-mono font-semibold">DSN</th>
                  <th className="px-2 py-2 font-mono font-semibold">KSL</th>
                  <th className="px-2 py-2 font-mono font-semibold">INV</th>
                  <th className="py-2 pl-2 text-right font-semibold">Total</th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {recap.months.map((m) => (
                  <tr key={m.month}>
                    <td className="text-navy-900 py-2.5 pr-3 font-semibold">
                      {formatMonthLabel(m.month)}
                    </td>
                    <td className="px-2 py-2.5 font-mono">{m.surat}</td>
                    <td className="px-2 py-2.5 font-mono">{m.desain}</td>
                    <td className="px-2 py-2.5 font-mono">{m.konsul}</td>
                    <td className="px-2 py-2.5 font-mono">{m.inventaris}</td>
                    <td className="text-navy-900 py-2.5 pl-2 text-right font-mono font-bold">
                      {m.total}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Bottom 2 Columns: Top Departments + Most Borrowed Equipment */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="border-border border-b pb-3">
            <CardTitle className="text-base">Departemen Paling Aktif</CardTitle>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {recap.topDepartments.length === 0 ? (
              <p className="text-foreground-muted text-sm">Belum ada data pengajuan.</p>
            ) : (
              <ul className="divide-border divide-y text-sm">
                {recap.topDepartments.map((d) => (
                  <li key={d.department} className="flex items-center justify-between py-2.5">
                    <span className="text-navy-900 font-semibold">{d.department}</span>
                    <span className="border-navy-200 bg-navy-50 text-navy-900 rounded-full border px-2.5 py-0.5 font-mono text-xs font-bold">
                      {d.total} tiket
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="border-border border-b pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Box className="text-navy-700 size-4" aria-hidden="true" />
              <span>Barang Inventaris Paling Sering Dipinjam</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 sm:p-5">
            {recap.topBorrowedItems.length === 0 ? (
              <p className="text-foreground-muted text-sm">Belum ada riwayat peminjaman.</p>
            ) : (
              <ul className="divide-border divide-y text-sm">
                {recap.topBorrowedItems.map((item) => (
                  <li
                    key={item.itemName}
                    className="flex items-center justify-between gap-2 py-2.5"
                  >
                    <span className="text-navy-900 font-semibold">{item.itemName}</span>
                    <span className="text-foreground-muted shrink-0 font-mono text-xs">
                      <strong className="text-navy-900">{item.totalLoans}x</strong> pinjam (
                      {item.totalQty} unit)
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
