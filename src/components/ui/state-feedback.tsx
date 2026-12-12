import { AlertCircle, Inbox } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "border-border-strong/70 bg-surface flex flex-col items-center justify-center rounded-2xl border border-dashed px-6 py-10 text-center",
        className,
      )}
    >
      <div className="border-border bg-surface-subtle text-navy-700 flex size-11 items-center justify-center rounded-[10px] border">
        <Inbox className="size-5" aria-hidden="true" />
      </div>
      <h3 className="font-heading text-foreground mt-4 text-base font-bold">{title}</h3>
      <p className="text-foreground-muted mt-1.5 max-w-md text-sm leading-relaxed">{description}</p>
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

interface ErrorAlertProps {
  title?: string;
  message: string;
  action?: ReactNode;
  className?: string;
}

export function ErrorAlert({
  title = "Terjadi kendala saat memuat data",
  message,
  action,
  className,
}: ErrorAlertProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col gap-3 rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-4 sm:flex-row sm:items-start sm:justify-between",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <AlertCircle
          className="mt-0.5 size-5 shrink-0 text-[var(--status-danger-fg)]"
          aria-hidden="true"
        />
        <div className="space-y-1">
          <p className="text-sm font-bold text-[var(--status-danger-fg)]">{title}</p>
          <p className="text-sm leading-relaxed text-[var(--status-danger-fg)]/90">{message}</p>
        </div>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function LoadingCardSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Memuat data"
      className="border-border bg-surface space-y-3 rounded-2xl border p-5"
    >
      <div className="bg-surface-subtle h-4 w-32 animate-pulse rounded" />
      <div className="bg-surface-subtle h-6 w-2/3 animate-pulse rounded" />
      <div className="space-y-2 pt-2">
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className="bg-surface-subtle h-3.5 animate-pulse rounded"
            style={{ width: `${88 - idx * 14}%` }}
          />
        ))}
      </div>
    </div>
  );
}
