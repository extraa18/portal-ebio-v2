import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  CircleDot,
  Clock,
  LoaderCircle,
  PackageCheck,
  PackageOpen,
  XCircle,
} from "lucide-react";
import type { ComponentType } from "react";
import { cn } from "@/lib/utils";

export type BadgeStatusKey =
  | "baru"
  | "diproses"
  | "selesai"
  | "ditolak"
  | "dibatalkan"
  | "menunggu"
  | "dipinjam"
  | "dikembalikan"
  | "terlambat"
  | "aktif"
  | "nonaktif"
  | "kedaluwarsa";

interface StatusConfig {
  label: string;
  className: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
}

const STATUS_MAP: Record<BadgeStatusKey, StatusConfig> = {
  baru: {
    label: "Baru",
    className:
      "border-[var(--status-neutral-border)] bg-[var(--status-neutral-bg)] text-[var(--status-neutral-fg)]",
    icon: CircleDot,
  },
  diproses: {
    label: "Diproses",
    className:
      "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info-fg)]",
    icon: LoaderCircle,
  },
  selesai: {
    label: "Selesai",
    className:
      "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
    icon: CheckCircle2,
  },
  ditolak: {
    label: "Ditolak",
    className:
      "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]",
    icon: XCircle,
  },
  dibatalkan: {
    label: "Dibatalkan",
    className:
      "border-[var(--status-muted-border)] bg-[var(--status-muted-bg)] text-[var(--status-muted-fg)]",
    icon: Ban,
  },
  menunggu: {
    label: "Menunggu Persetujuan",
    className:
      "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
    icon: Clock,
  },
  dipinjam: {
    label: "Dipinjam",
    className:
      "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
    icon: PackageOpen,
  },
  dikembalikan: {
    label: "Dikembalikan",
    className:
      "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
    icon: PackageCheck,
  },
  terlambat: {
    label: "Terlambat",
    className:
      "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]",
    icon: AlertTriangle,
  },
  aktif: {
    label: "Aktif",
    className:
      "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
    icon: CheckCircle2,
  },
  nonaktif: {
    label: "Nonaktif",
    className:
      "border-[var(--status-muted-border)] bg-[var(--status-muted-bg)] text-[var(--status-muted-fg)]",
    icon: Ban,
  },
  kedaluwarsa: {
    label: "Kedaluwarsa",
    className:
      "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]",
    icon: Clock,
  },
};

interface StatusBadgeProps {
  status: BadgeStatusKey;
  className?: string;
}

/**
 * Accessible semantic status badge. Always combines a distinct icon, border,
 * and Indonesian text label so status is never conveyed by color alone (WCAG 1.4.1).
 */
export function StatusBadge({ status, className }: StatusBadgeProps) {
  const config = STATUS_MAP[status];
  const Icon = config.icon;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        config.className,
        className,
      )}
    >
      <Icon className="size-3.5 shrink-0" aria-hidden={true} />
      <span>{config.label}</span>
    </span>
  );
}
