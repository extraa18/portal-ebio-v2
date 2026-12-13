import Link from "next/link";
import { ArrowLeft, FileSearch } from "lucide-react";
import { QuickTrackBar } from "@/components/home/quick-track-bar";
import { PortalShell } from "@/components/layout/portal-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";

/**
 * Intentionally static, input-independent 404 view for `/lacak/*` (F-15 / DEC-024).
 * Never echoes the requested slug or distinguishes short codes from missing tickets,
 * guaranteeing uniform 404 response bodies across enumeration probes.
 */
export function TrackNotFoundView() {
  return (
    <PortalShell>
      <div className="mx-auto max-w-xl space-y-6 px-4 py-10 sm:py-16">
        <Link
          href="/"
          className="text-foreground-muted hover:text-navy-700 inline-flex items-center gap-1.5 text-sm font-medium transition-colors"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>Kembali ke Beranda</span>
        </Link>

        <Card className="shadow-[var(--shadow-card)]">
          <CardHeader className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="border-border bg-surface-subtle text-navy-700 flex size-11 shrink-0 items-center justify-center rounded-xl border">
                <FileSearch className="size-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-foreground-muted font-mono text-xs font-semibold uppercase">
                  Pelacakan Tiket
                </p>
                <h1 className="font-heading text-navy-900 text-2xl font-bold tracking-tight">
                  Tiket tidak ditemukan
                </h1>
              </div>
            </div>
            <CardDescription>
              Pastikan kamu memasukkan kode lacak lengkap yang diberikan saat pengajuan (contoh:{" "}
              <span className="text-foreground font-mono">SRT-0142-k7m2x9q4</span>) atau membuka
              langsung tautan lacak dari pesan WhatsApp. Tiket yang tautannya diperbarui atau sudah
              dihapus tidak lagi tersedia pada tautan lama.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="border-border bg-background rounded-xl border p-4">
              <QuickTrackBar />
            </div>
            <div className="flex flex-wrap gap-2.5">
              <Button asChild variant="default">
                <Link href="/sop/surat">Ajukan Permintaan Surat</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/">Kembali ke Beranda</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </PortalShell>
  );
}
