"use client";

import { useRouter } from "next/navigation";
import { LoaderCircle, Search } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { revealFeedbackElement } from "@/lib/use-feedback-scroll";
import { extractTrackingSlugFromUserInput } from "@/modules/tickets/tracking-token-shared";

export function QuickTrackBar() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [navigating, setNavigating] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!navigating) return;
    const timer = window.setTimeout(() => setNavigating(false), 6000);
    return () => window.clearTimeout(timer);
  }, [navigating]);

  function focusInvalidInput() {
    requestAnimationFrame(() => {
      revealFeedbackElement(inputRef.current, {
        block: "center",
        focus: true,
        blurActiveInput: false,
      });
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (navigating) return;
    const raw = code.trim();

    if (!raw) {
      setError("Masukkan kode lacak lengkap terlebih dahulu, misalnya SRT-0142-k7m2x9q4.");
      focusInvalidInput();
      return;
    }

    const extractedSlug = extractTrackingSlugFromUserInput(raw);
    if (!extractedSlug) {
      setError(
        "Format kode lacak belum cocok. Gunakan kode lacak lengkap (contoh: SRT-0142-k7m2x9q4) atau tempel tautan /lacak/... dari pesan WhatsApp.",
      );
      focusInvalidInput();
      return;
    }

    setError(null);
    setNavigating(true);
    router.push(`/lacak/${encodeURIComponent(extractedSlug)}`);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-2">
      <Label htmlFor="quick-track-code" className="text-foreground text-sm font-semibold">
        Lacak tiket
      </Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Input
            ref={inputRef}
            id="quick-track-code"
            name="code"
            value={code}
            onChange={(event) => {
              setCode(event.target.value);
              if (error) setError(null);
            }}
            placeholder="Contoh: SRT-0142-k7m2x9q4 atau tempel tautan lacak"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error ? "true" : undefined}
            aria-describedby={error ? "quick-track-error" : undefined}
            className="scroll-mt-24 font-mono"
          />
        </div>
        <Button
          type="submit"
          size="lg"
          disabled={navigating}
          aria-busy={navigating}
          className="sm:w-auto"
        >
          {navigating ? (
            <>
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              <span>Mengirim…</span>
            </>
          ) : (
            <>
              <Search className="size-4" aria-hidden="true" />
              <span>Lacak Tiket</span>
            </>
          )}
        </Button>
      </div>
      {error ? (
        <p
          id="quick-track-error"
          role="alert"
          aria-live="assertive"
          className="scroll-mt-24 text-xs font-medium text-[var(--status-danger-fg)]"
        >
          {error}
        </p>
      ) : null}
    </form>
  );
}
