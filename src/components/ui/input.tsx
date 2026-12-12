import * as React from "react";
import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "border-border-strong bg-surface text-foreground focus-visible:border-primary disabled:bg-surface-subtle disabled:text-foreground-muted aria-invalid:border-destructive flex min-h-11 w-full rounded-[10px] border px-3.5 py-2 text-sm transition-colors placeholder:text-[#76736b] disabled:cursor-not-allowed aria-invalid:bg-[var(--status-danger-bg)]/40",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
