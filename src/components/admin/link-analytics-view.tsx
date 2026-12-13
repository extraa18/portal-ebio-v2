"use client";

import { useState } from "react";
import { Monitor, Smartphone, Tablet, Bot, HelpCircle, Globe } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface DailyPoint {
  date: string;
  clicks: number;
}

interface DeviceSlice {
  device: string;
  clicks: number;
  percent: number;
}

interface ReferrerSlice {
  referrer: string;
  clicks: number;
  percent: number;
}

interface LinkAnalyticsViewProps {
  dailySeries: DailyPoint[];
  devices: DeviceSlice[];
  topReferrers: ReferrerSlice[];
}

const DEVICE_LABELS: Record<string, { label: string; icon: typeof Smartphone }> = {
  mobile: { label: "Ponsel", icon: Smartphone },
  desktop: { label: "Desktop", icon: Monitor },
  tablet: { label: "Tablet", icon: Tablet },
  bot: { label: "Bot / Pratinjau", icon: Bot },
  unknown: { label: "Tidak Diketahui", icon: HelpCircle },
};

function formatShortDateId(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  if (!year || !month || !day) return isoDate;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function LinkAnalyticsView({ dailySeries, devices, topReferrers }: LinkAnalyticsViewProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [showDataTable, setShowDataTable] = useState(false);

  const maxClicks = Math.max(1, ...dailySeries.map((d) => d.clicks));
  const peakDay = dailySeries.reduce<DailyPoint | null>(
    (best, cur) => (!best || cur.clicks > best.clicks ? cur : best),
    null,
  );
  const activePoint =
    selectedIndex !== null ? dailySeries[selectedIndex] : (peakDay ?? dailySeries.at(-1) ?? null);

  return (
    <div className="space-y-6">
      {/* Daily Clicks Bar Chart (Custom Lightweight Accessible SVG) */}
      <Card>
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <CardTitle className="text-navy-900 text-lg">Klik Harian (30 Hari Terakhir)</CardTitle>
            <CardDescription>
              Menggabungkan log klik mentah dan agregat harian (WIB) agar riwayat tetap akurat
              setelah retensi 12 bulan.
            </CardDescription>
          </div>
          {activePoint ? (
            <div className="border-navy-200 bg-navy-50 rounded-xl border px-3 py-1.5 text-right">
              <p className="text-navy-700 font-mono text-[11px]">
                {formatShortDateId(activePoint.date)}
              </p>
              <p className="text-navy-900 font-mono text-sm font-bold">
                {activePoint.clicks.toLocaleString("id-ID")} klik
              </p>
            </div>
          ) : null}
        </CardHeader>

        <CardContent className="space-y-4">
          <figure className="space-y-2">
            <div className="overflow-x-auto pb-1">
              <svg
                role="img"
                aria-label="Grafik batang klik harian 30 hari terakhir"
                viewBox={`0 0 ${dailySeries.length * 22} 160`}
                className="h-44 w-full min-w-[540px]"
              >
                {/* Horizontal subtle grid lines */}
                {[0.25, 0.5, 0.75, 1].map((ratio) => (
                  <line
                    key={ratio}
                    x1={0}
                    x2={dailySeries.length * 22}
                    y1={136 - ratio * 116}
                    y2={136 - ratio * 116}
                    stroke="#DCD9D0"
                    strokeDasharray="3 3"
                    strokeWidth={1}
                  />
                ))}

                {dailySeries.map((point, idx) => {
                  const barHeight =
                    point.clicks > 0 ? Math.max(6, (point.clicks / maxClicks) * 116) : 3;
                  const x = idx * 22 + 3;
                  const y = 136 - barHeight;
                  const isPeak = peakDay && point.clicks > 0 && point.date === peakDay.date;
                  const isSelected = selectedIndex === idx;
                  const fill = isSelected
                    ? "#092A47"
                    : isPeak
                      ? "#F2CA13"
                      : point.clicks > 0
                        ? "#104A7B"
                        : "#E5E2DA";

                  return (
                    <g
                      key={point.date}
                      tabIndex={0}
                      role="button"
                      aria-label={`${formatShortDateId(point.date)}: ${point.clicks} klik`}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onFocus={() => setSelectedIndex(idx)}
                      onClick={() => setSelectedIndex(idx)}
                      className="focus-visible:outline-navy-700 cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-offset-2"
                    >
                      <rect x={x - 2} y={14} width={20} height={126} fill="transparent" />
                      <rect x={x} y={y} width={15} height={barHeight} rx={4} fill={fill} />
                      {idx % 5 === 0 || idx === dailySeries.length - 1 ? (
                        <text
                          x={x + 7.5}
                          y={153}
                          textAnchor="middle"
                          fontSize="9"
                          fill="#57554F"
                          fontFamily="var(--font-jetbrains-mono), monospace"
                        >
                          {point.date.slice(8)}/{point.date.slice(5, 7)}
                        </text>
                      ) : null}
                    </g>
                  );
                })}
              </svg>
            </div>
            <figcaption className="text-foreground-muted flex flex-wrap items-center justify-between gap-2 text-xs">
              <span>
                Sentuh atau arahkan kursor pada batang untuk melihat jumlah klik per tanggal.
              </span>
              <button
                type="button"
                onClick={() => setShowDataTable((v) => !v)}
                className="text-navy-700 cursor-pointer font-semibold underline-offset-4 hover:underline"
              >
                {showDataTable ? "Sembunyikan tabel data" : "Lihat sebagai tabel"}
              </button>
            </figcaption>
          </figure>

          {/* Accessible Semantic Table Alternative (Modern Web Guidance) */}
          {showDataTable ? (
            <div className="border-border max-h-60 overflow-y-auto rounded-xl border">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">Tabel klik harian 30 hari terakhir</caption>
                <thead className="border-border bg-surface-subtle text-foreground-muted sticky top-0 border-b">
                  <tr>
                    <th scope="col" className="px-3 py-2">
                      Tanggal (WIB)
                    </th>
                    <th scope="col" className="px-3 py-2 text-right">
                      Jumlah Klik
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {[...dailySeries].reverse().map((row) => (
                    <tr key={row.date}>
                      <td className="px-3 py-1.5 font-mono">{row.date}</td>
                      <td className="px-3 py-1.5 text-right font-mono font-semibold">
                        {row.clicks}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Devices + Top Referrers */}
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-navy-900 text-base">Rincian Perangkat</CardTitle>
            <CardDescription>Distribusi perangkat pengunjung tautan.</CardDescription>
          </CardHeader>
          <CardContent>
            {devices.length === 0 ? (
              <p className="text-foreground-muted text-sm">Belum ada data klik tercatat.</p>
            ) : (
              <ul className="space-y-3.5">
                {devices.map((item) => {
                  const meta = DEVICE_LABELS[item.device] ?? DEVICE_LABELS.unknown!;
                  const Icon = meta.icon;
                  return (
                    <li key={item.device} className="space-y-1.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="text-foreground inline-flex items-center gap-2 font-medium">
                          <Icon className="text-navy-700 size-4" aria-hidden="true" />
                          {meta.label}
                        </span>
                        <span className="text-navy-900 font-mono text-xs font-semibold">
                          {item.clicks.toLocaleString("id-ID")} ({item.percent}%)
                        </span>
                      </div>
                      <div className="bg-surface-subtle h-2 w-full overflow-hidden rounded-full">
                        <div
                          className="bg-navy-700 h-full rounded-full"
                          style={{ width: `${Math.max(3, item.percent)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-navy-900 text-base">Sumber Referrer Teratas</CardTitle>
            <CardDescription>Domain asal klik sebelum pengunjung dialihkan.</CardDescription>
          </CardHeader>
          <CardContent>
            {topReferrers.length === 0 ? (
              <p className="text-foreground-muted text-sm">Belum ada data referrer tercatat.</p>
            ) : (
              <ul className="space-y-3.5">
                {topReferrers.map((item) => (
                  <li key={item.referrer} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="text-foreground inline-flex min-w-0 items-center gap-2 font-medium">
                        <Globe className="text-navy-700 size-4 shrink-0" aria-hidden="true" />
                        <span className="truncate font-mono text-xs">
                          {item.referrer === "direct"
                            ? "Langsung / QR / Tanpa Referrer"
                            : item.referrer}
                        </span>
                      </span>
                      <span className="text-navy-900 shrink-0 font-mono text-xs font-semibold">
                        {item.clicks.toLocaleString("id-ID")} ({item.percent}%)
                      </span>
                    </div>
                    <div className="bg-surface-subtle h-2 w-full overflow-hidden rounded-full">
                      <div
                        className="bg-gold-400 h-full rounded-full"
                        style={{ width: `${Math.max(3, item.percent)}%` }}
                      />
                    </div>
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
