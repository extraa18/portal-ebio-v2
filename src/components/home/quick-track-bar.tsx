"use client";

import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { extractTrackingSlugFromUserInput } from "@/modules/tickets/tracking-token-shared";

export function QuickTrackBar() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = code.trim();

    if (!raw) {
      setError("Masukkan kode lacak lengkap terlebih dahulu, misalnya SRT-0142-k7m2x9q4.");
      return;
    }

    const extractedSlug = extractTrackingSlugFromUserInput(raw);
    if (!extractedSlug) {
      setError(
        "Format kode lacak belum cocok. Gunakan kode lacak lengkap (contoh: SRT-0142-k7m2x9q4) atau tempel tautan /lacak/... dari pesan WhatsApp.",
      );
      return;
    }

    setError(null);
    router.push(`/lacak/${encodeURIComponent(extractedSlug)}`);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-2">
      <Label
        htmlFor="quick-track-code"
        className="text-foreground-muted text-xs tracking-wide uppercase"
      >
        Sudah punya kode lacak? Pantau progresnya langsung
      </Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Input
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
            className="font-mono"
          />
        </div>
        <Button type="submit" size="lg" className="sm:w-auto">
          <Search className="size-4" aria-hidden="true" />
          <span>Lacak Tiket</span>
        </Button>
      </div>
      {error ? (
        <p
          id="quick-track-error"
          role="alert"
          className="text-xs font-medium text-[var(--status-danger-fg)]"
        >
          {error}
        </p>
      ) : null}
    </form>
  );
}
