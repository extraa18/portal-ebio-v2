import * as React from "react";
import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "border-border-strong bg-surface text-foreground focus-visible:border-primary disabled:bg-surface-subtle disabled:text-foreground-muted aria-invalid:border-destructive flex min-h-28 w-full resize-y rounded-[10px] border px-3.5 py-2.5 text-sm leading-relaxed transition-colors placeholder:text-[#76736b] disabled:cursor-not-allowed aria-invalid:bg-[var(--status-danger-bg)]/40",
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
