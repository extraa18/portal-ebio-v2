"use client";

import { Download, Loader2, QrCode } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { generateEbioQrPngDataUrl, generateEbioQrSvg } from "@/modules/shortener/qr";

interface QrCodePanelProps {
  url: string;
  slug: string;
  compact?: boolean;
}

interface QrResultState {
  url: string;
  svg: string | null;
  png: string | null;
  error: string | null;
}

export function QrCodePanel({ url, slug, compact = false }: QrCodePanelProps) {
  const [qrState, setQrState] = useState<QrResultState | null>(null);

  useEffect(() => {
    let cancelled = false;

    Promise.all([generateEbioQrSvg(url), generateEbioQrPngDataUrl(url, 1024)])
      .then(([svg, png]) => {
        if (cancelled) return;
        setQrState({ url, svg, png, error: null });
      })
      .catch(() => {
        if (cancelled) return;
        setQrState({
          url,
          svg: null,
          png: null,
          error: "Gagal membuat QR code untuk tautan ini.",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [url]);

  const isCurrent = qrState?.url === url;
  const svgMarkup = isCurrent ? qrState.svg : null;
  const pngDataUrl = isCurrent ? qrState.png : null;
  const error = isCurrent ? qrState.error : null;

  function downloadPng() {
    if (!pngDataUrl) return;
    const anchor = document.createElement("a");
    anchor.href = pngDataUrl;
    anchor.download = `qr-ebio-${slug}.png`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
  }

  function downloadSvg() {
    if (!svgMarkup) return;
    const blob = new Blob([svgMarkup], { type: "image/svg+xml;charset=utf-8" });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = `qr-ebio-${slug}.svg`;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(objectUrl);
  }

  return (
    <div className="border-border bg-surface flex flex-col items-center gap-3 rounded-2xl border p-4 text-center">
      <div className="flex w-full items-center justify-between text-xs">
        <span className="text-navy-900 inline-flex items-center gap-1.5 font-mono font-semibold">
          <QrCode className="text-navy-700 size-3.5" aria-hidden="true" />
          QR E-BIO
        </span>
        <span className="text-foreground-muted font-mono text-[11px]">ECC Q · Navy</span>
      </div>

      {/* Pure white quiet-zone container for crisp camera scanning */}
      <div
        className={`border-border flex items-center justify-center overflow-hidden rounded-xl border bg-white p-2 ${
          compact ? "size-40" : "size-48"
        }`}
      >
        {error ? (
          <p className="px-2 text-xs text-[var(--status-danger-fg)]">{error}</p>
        ) : pngDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={pngDataUrl}
            alt={`QR Code untuk ${url}`}
            width={compact ? 160 : 192}
            height={compact ? 160 : 192}
            className="size-full object-contain"
          />
        ) : (
          <div role="status" aria-label="Menyiapkan QR code" className="text-foreground-muted">
            <Loader2 className="size-6 animate-spin" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="grid w-full grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!pngDataUrl}
          onClick={downloadPng}
          className="w-full"
        >
          <Download className="size-3.5" aria-hidden="true" />
          <span>PNG</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={!svgMarkup}
          onClick={downloadSvg}
          className="w-full"
        >
          <Download className="size-3.5" aria-hidden="true" />
          <span>SVG</span>
        </Button>
      </div>
    </div>
  );
}
