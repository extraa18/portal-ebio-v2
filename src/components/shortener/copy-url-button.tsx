"use client";

import { AlertCircle, Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface CopyUrlButtonProps {
  value: string;
  label?: string;
  copiedLabel?: string;
  variant?: "default" | "gold" | "secondary" | "outline" | "ghost";
  size?: "sm" | "default" | "lg" | "icon";
  className?: string;
  ariaLabel?: string;
}

/**
 * Accessible copy button following Modern Web Guidance:
 * - Never disables the button while showing feedback (preserves keyboard focus & retries).
 * - Places `role="status"` live region outside `<button>` so screen readers reliably announce it.
 * - Swaps icon + text (never relies on color alone).
 */
export function CopyUrlButton({
  value,
  label = "Salin",
  copiedLabel = "Tersalin",
  variant = "gold",
  size = "default",
  className,
  ariaLabel,
}: CopyUrlButtonProps) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const [announcement, setAnnouncement] = useState("");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toggleCountRef = useRef(0);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  async function handleCopy() {
    if (timerRef.current) clearTimeout(timerRef.current);
    toggleCountRef.current += 1;
    // Append alternating NBSP so VoiceOver re-announces consecutive identical messages
    const suffix = toggleCountRef.current % 2 === 0 ? "\u00A0" : "";

    try {
      await navigator.clipboard.writeText(value);
      setState("copied");
      setAnnouncement(`${copiedLabel}${suffix}`);
    } catch {
      setState("failed");
      setAnnouncement(`Gagal menyalin${suffix}`);
    }

    timerRef.current = setTimeout(() => {
      setState("idle");
      setAnnouncement("");
    }, 2200);
  }

  return (
    <span className="inline-flex items-center">
      <Button
        type="button"
        variant={variant}
        size={size}
        onClick={handleCopy}
        aria-label={size === "icon" ? (ariaLabel ?? label) : undefined}
        className={cn(className)}
      >
        {state === "copied" ? (
          <Check className="size-4" aria-hidden="true" />
        ) : state === "failed" ? (
          <AlertCircle className="size-4" aria-hidden="true" />
        ) : (
          <Copy className="size-4" aria-hidden="true" />
        )}
        {size !== "icon" ? (
          <span>
            {state === "copied" ? copiedLabel : state === "failed" ? "Gagal salin" : label}
          </span>
        ) : null}
      </Button>
      <span role="status" className="sr-only">
        {announcement}
      </span>
    </span>
  );
}
