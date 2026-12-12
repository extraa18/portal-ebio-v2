"use client";

import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const TICKET_CODE_PATTERN = /^(SRT|DSN|KSL|INV)-\d{3,6}$/i;

export function QuickTrackBar() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = code.trim().toUpperCase();

    if (!normalized) {
      setError("Masukkan kode tiket terlebih dahulu, misalnya SRT-0142.");
      return;
    }

    if (!TICKET_CODE_PATTERN.test(normalized)) {
      setError(
        "Format kode belum cocok. Gunakan format SRT-0142, DSN-0031, KSL-0009, atau INV-0075.",
      );
      return;
    }

    setError(null);
    router.push(`/lacak/${encodeURIComponent(normalized)}`);
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-2">
      <Label
        htmlFor="quick-track-code"
        className="text-foreground-muted text-xs tracking-wide uppercase"
      >
        Sudah punya kode tiket? Lacak progresnya langsung
      </Label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Input
            id="quick-track-code"
            name="code"
            value={code}
            onChange={(event) => {
              setCode(event.target.value.toUpperCase());
              if (error) setError(null);
            }}
            placeholder="Contoh: SRT-0142"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error ? "true" : undefined}
            aria-describedby={error ? "quick-track-error" : undefined}
            className="font-mono uppercase"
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
