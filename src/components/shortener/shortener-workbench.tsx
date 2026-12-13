"use client";

import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  ExternalLink,
  History,
  Link2,
  Loader2,
  Plus,
  QrCode,
  Sparkles,
  Trash2,
  XCircle,
} from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { CopyUrlButton } from "@/components/shortener/copy-url-button";
import { QrCodePanel } from "@/components/shortener/qr-code-panel";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/state-feedback";

interface CreatedLinkItem {
  id: number;
  slug: string;
  shortUrl: string;
  targetUrl: string;
  title: string | null;
  expiresAt: string | null;
  createdAt: string;
}

type AliasCheckState =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "available"; message: string }
  | { status: "unavailable"; message: string };

const RECENT_STORAGE_KEY = "ebio_recent_shortlinks_v1";
const RECENT_STORAGE_EVENT = "ebio-recent-shortlinks-change";
const MAX_RECENT_LINKS = 8;
const EMPTY_RECENT_SNAPSHOT = "[]";

function subscribeRecentLinks(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(RECENT_STORAGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(RECENT_STORAGE_EVENT, callback);
  };
}

function getRecentLinksSnapshot(): string {
  try {
    return window.localStorage.getItem(RECENT_STORAGE_KEY) ?? EMPTY_RECENT_SNAPSHOT;
  } catch {
    return EMPTY_RECENT_SNAPSHOT;
  }
}

function getRecentLinksServerSnapshot(): string {
  return EMPTY_RECENT_SNAPSHOT;
}

function parseRecentLinks(raw: string): CreatedLinkItem[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed.slice(0, MAX_RECENT_LINKS) as CreatedLinkItem[]) : [];
  } catch {
    return [];
  }
}

function formatShortDate(iso: string | null): string | null {
  if (!iso) return null;
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      weekday: "short",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return null;
  }
}

function getTodayDateStringWib(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function ShortenerWorkbench({ hostLabel }: { hostLabel: string }) {
  const [targetUrl, setTargetUrl] = useState("");
  const [customSlug, setCustomSlug] = useState("");
  const [title, setTitle] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [aliasCheck, setAliasCheck] = useState<AliasCheckState>({ status: "idle" });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<{ field?: string; message: string } | null>(null);

  const [activeResult, setActiveResult] = useState<CreatedLinkItem | null>(null);
  const recentRaw = useSyncExternalStore(
    subscribeRecentLinks,
    getRecentLinksSnapshot,
    getRecentLinksServerSnapshot,
  );
  const recentLinks = parseRecentLinks(recentRaw);

  const resultSectionRef = useRef<HTMLDivElement>(null);
  const urlInputRef = useRef<HTMLInputElement>(null);

  function saveRecentLink(item: CreatedLinkItem) {
    const next = [item, ...recentLinks.filter((entry) => entry.slug !== item.slug)].slice(
      0,
      MAX_RECENT_LINKS,
    );
    try {
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(RECENT_STORAGE_EVENT));
    } catch {
      // Ignore quota/private mode errors
    }
  }

  function clearRecentLinks() {
    try {
      window.localStorage.removeItem(RECENT_STORAGE_KEY);
      window.dispatchEvent(new Event(RECENT_STORAGE_EVENT));
    } catch {
      // Ignore
    }
  }

  // Real-time debounced alias availability check (updates state only inside async callbacks)
  useEffect(() => {
    const trimmed = customSlug.trim().toLowerCase();
    if (!trimmed) return;

    const controller = new AbortController();

    const timeout = setTimeout(async () => {
      try {
        const res = await fetch(`/api/shortener/check?slug=${encodeURIComponent(trimmed)}`, {
          signal: controller.signal,
        });
        const data = (await res.json()) as { available?: boolean; message?: string };

        if (data.available) {
          setAliasCheck({
            status: "available",
            message: data.message ?? `Alias "${trimmed}" tersedia.`,
          });
        } else {
          setAliasCheck({
            status: "unavailable",
            message: data.message ?? `Alias "${trimmed}" tidak dapat digunakan.`,
          });
        }
      } catch (err) {
        if ((err as { name?: string })?.name === "AbortError") return;
        setAliasCheck({ status: "idle" });
      }
    }, 350);

    return () => {
      clearTimeout(timeout);
      controller.abort();
    };
  }, [customSlug]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (!targetUrl.trim()) {
      setFormError({ field: "targetUrl", message: "URL tujuan wajib diisi." });
      return;
    }

    if (customSlug.trim() && aliasCheck.status === "unavailable") {
      setFormError({ field: "customSlug", message: aliasCheck.message });
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch("/api/shortener/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUrl: targetUrl.trim(),
          customSlug: customSlug.trim() || undefined,
          title: title.trim() || undefined,
          expiresAt: expiresAt || null,
          _hp: honeypot,
        }),
      });

      const data = (await response.json()) as {
        ok?: boolean;
        field?: string;
        message?: string;
        link?: CreatedLinkItem;
      };

      if (!response.ok || !data.ok || !data.link) {
        setFormError({
          field: data.field,
          message: data.message ?? "Gagal membuat tautan pendek. Coba periksa isian Anda.",
        });
        return;
      }

      setActiveResult(data.link);
      saveRecentLink(data.link);
      setTargetUrl("");
      setCustomSlug("");
      setTitle("");
      setExpiresAt("");
      setAliasCheck({ status: "idle" });

      // Smoothly bring the result card into view on 360px mobile screens
      requestAnimationFrame(() => {
        resultSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    } catch {
      setFormError({
        message: "Koneksi ke server terputus. Periksa jaringan internet Anda lalu coba lagi.",
      });
    } finally {
      setSubmitting(false);
    }
  }

  function handleResetForNew() {
    setActiveResult(null);
    setFormError(null);
    requestAnimationFrame(() => {
      urlInputRef.current?.focus();
    });
  }

  return (
    <div className="space-y-8">
      {/* Main Grid: Form Left (7 cols), Info/Result Right or Stacked */}
      <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
        {/* Form Card */}
        <Card className="border-t-navy-700 overflow-hidden border-t-4 lg:col-span-7">
          <CardHeader>
            <h2 className="font-heading text-navy-900 text-xl font-bold tracking-tight">
              Buat Tautan Pendek Baru
            </h2>
            <CardDescription>
              Tempel URL panjang dari Google Forms, Drive, atau dokumen kegiatan. Kosongkan alias
              untuk kode acak yang mudah dibaca.
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} noValidate className="space-y-5">
              {/* Hidden anti-spam honeypot field (D1) */}
              <div className="sr-only" aria-hidden="true">
                <label htmlFor="shortener-hp-website">Biarkan kosong</label>
                <input
                  id="shortener-hp-website"
                  name="_hp"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                />
              </div>

              {/* Target URL */}
              <div className="space-y-1.5">
                <Label htmlFor="shortener-target-url" required>
                  URL Tujuan
                </Label>
                <Input
                  ref={urlInputRef}
                  id="shortener-target-url"
                  name="targetUrl"
                  type="url"
                  required
                  value={targetUrl}
                  onChange={(e) => {
                    setTargetUrl(e.target.value);
                    if (formError?.field === "targetUrl") setFormError(null);
                  }}
                  placeholder="https://docs.google.com/forms/d/e/..."
                  autoComplete="url"
                  aria-invalid={formError?.field === "targetUrl" ? "true" : undefined}
                  aria-describedby="shortener-url-hint"
                />
                <p id="shortener-url-hint" className="text-foreground-muted text-xs">
                  Wajib diawali <code className="font-mono">https://</code> atau{" "}
                  <code className="font-mono">http://</code>.
                </p>
              </div>

              {/* Alias Kustom + Cek Ketersediaan */}
              <div className="space-y-1.5">
                <Label htmlFor="shortener-custom-slug">Alias Kustom (Opsional)</Label>
                <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-0">
                  <span
                    aria-hidden="true"
                    className="border-border-strong bg-surface-subtle text-foreground-muted inline-flex min-h-11 items-center rounded-[10px] border px-3 font-mono text-xs font-semibold sm:rounded-r-none sm:border-r-0"
                  >
                    {hostLabel}/
                  </span>
                  <Input
                    id="shortener-custom-slug"
                    name="customSlug"
                    value={customSlug}
                    onChange={(e) => {
                      // Normalize spaces and uppercase cleanly while typing
                      const cleaned = e.target.value.toLowerCase().replace(/\s+/g, "-");
                      setCustomSlug(cleaned);
                      setAliasCheck(cleaned.trim() ? { status: "checking" } : { status: "idle" });
                      if (formError?.field === "customSlug") setFormError(null);
                    }}
                    placeholder="webinar-beasiswa-2026"
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={
                      formError?.field === "customSlug" || aliasCheck.status === "unavailable"
                        ? "true"
                        : undefined
                    }
                    aria-describedby="shortener-slug-status"
                    className="font-mono sm:rounded-l-none"
                  />
                </div>

                {/* Live Availability Status */}
                <div id="shortener-slug-status" aria-live="polite" className="min-h-5 text-xs">
                  {aliasCheck.status === "idle" ? (
                    <span className="text-foreground-muted">
                      Huruf kecil, angka, dan tanda hubung (-). Biarkan kosong untuk alias otomatis.
                    </span>
                  ) : aliasCheck.status === "checking" ? (
                    <span className="text-navy-700 inline-flex items-center gap-1.5 font-medium">
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      Memeriksa ketersediaan alias...
                    </span>
                  ) : aliasCheck.status === "available" ? (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--status-success-fg)]">
                      <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      {aliasCheck.message}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--status-danger-fg)]">
                      <XCircle className="size-3.5" aria-hidden="true" />
                      {aliasCheck.message}
                    </span>
                  )}
                </div>
              </div>

              {/* Optional Toggle: Title & Expiry */}
              <div className="border-border bg-surface-subtle/50 rounded-xl border p-3.5">
                <button
                  type="button"
                  aria-expanded={showAdvanced}
                  onClick={() => setShowAdvanced((v) => !v)}
                  className="text-navy-900 flex w-full cursor-pointer items-center justify-between gap-3 text-left text-xs font-semibold"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Calendar className="text-navy-700 size-3.5" aria-hidden="true" />
                    Opsi Tambahan: Label &amp; Tanggal Kedaluwarsa
                  </span>
                  <span className="text-foreground-muted font-mono text-[11px]">
                    {showAdvanced ? "Sembunyikan" : "Opsional"}
                  </span>
                </button>

                {showAdvanced ? (
                  <div className="border-border mt-4 grid gap-4 border-t pt-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="shortener-title">Label Kegiatan</Label>
                      <Input
                        id="shortener-title"
                        name="title"
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        placeholder="Misal: Form Pendaftaran Oprec"
                        maxLength={120}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="shortener-expires">Tanggal Kedaluwarsa</Label>
                      <Input
                        id="shortener-expires"
                        name="expiresAt"
                        type="date"
                        min={getTodayDateStringWib()}
                        value={expiresAt}
                        onChange={(e) => {
                          setExpiresAt(e.target.value);
                          if (formError?.field === "expiresAt") setFormError(null);
                        }}
                        aria-invalid={formError?.field === "expiresAt" ? "true" : undefined}
                      />
                      <p className="text-foreground-muted text-[11px]">
                        Kosongkan agar tautan tetap aktif permanen untuk poster cetak.
                      </p>
                    </div>
                  </div>
                ) : null}
              </div>

              {/* Form Error Alert */}
              {formError ? (
                <div
                  role="alert"
                  className="rounded-[10px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-sm font-medium text-[var(--status-danger-fg)]"
                >
                  {formError.message}
                </div>
              ) : null}

              <Button
                type="submit"
                variant="default"
                size="lg"
                disabled={submitting || aliasCheck.status === "checking"}
                className="w-full"
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    <span>Membuat tautan pendek...</span>
                  </>
                ) : (
                  <>
                    <Link2 className="size-4" aria-hidden="true" />
                    <span>Buat Tautan Pendek</span>
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Right Column: Result Celebration Card OR Practical Guidance */}
        <div ref={resultSectionRef} className="lg:col-span-5">
          <AnimatePresence mode="wait">
            {activeResult ? (
              <motion.div
                key={activeResult.slug}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                transition={{ duration: 0.25, ease: "easeOut" }}
                className="border-navy-900 bg-surface overflow-hidden rounded-2xl border shadow-[var(--shadow-lift)]"
              >
                {/* Confirmation Header */}
                <div className="flex items-center justify-between gap-2 border-b border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-5 py-3">
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-[var(--status-success-fg)]">
                    <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                    Tautan pendek siap dibagikan
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-[var(--status-success-fg)]">
                    AKTIF
                  </span>
                </div>

                <div className="space-y-4 p-5">
                  {/* Deep Navy Short URL Display + Copy */}
                  <div className="border-l-gold-400 bg-navy-900 space-y-3 rounded-xl border-l-4 p-4 text-white">
                    <div className="space-y-1">
                      <p className="text-navy-200 font-mono text-[11px] uppercase">
                        Tautan Pendek E-BIO
                      </p>
                      {activeResult.title ? (
                        <p className="font-heading text-sm font-bold break-words text-white">
                          {activeResult.title}
                        </p>
                      ) : null}
                      <a
                        href={activeResult.shortUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="group text-gold-400 inline-flex max-w-full items-center gap-1.5 font-mono text-base font-semibold break-all underline-offset-4 hover:underline"
                      >
                        <span>{activeResult.shortUrl.replace(/^https?:\/\//, "")}</span>
                        <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <CopyUrlButton
                        value={activeResult.shortUrl}
                        label="Salin Tautan"
                        copiedLabel="Tautan Tersalin"
                        variant="gold"
                        size="default"
                        className="flex-1 sm:flex-none"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="default"
                        onClick={handleResetForNew}
                        className="border border-white/20 text-white hover:bg-white/10 hover:text-white"
                      >
                        <Plus className="size-4" aria-hidden="true" />
                        <span>Buat Lagi</span>
                      </Button>
                    </div>
                  </div>

                  {/* Destination & Expiry Summary */}
                  <div className="border-border bg-surface-subtle/60 space-y-1 rounded-xl border px-3.5 py-2.5 text-xs">
                    {activeResult.title ? (
                      <p className="text-foreground">
                        <span className="font-semibold">Label Kegiatan: </span>
                        <span className="break-words">{activeResult.title}</span>
                      </p>
                    ) : null}
                    <p className="text-foreground-muted">
                      <span className="text-foreground font-semibold">Tujuan: </span>
                      <span className="break-all">{activeResult.targetUrl}</span>
                    </p>
                    {activeResult.expiresAt ? (
                      <p className="text-[var(--status-warning-fg)]">
                        <span className="font-semibold">Berakhir pada: </span>
                        {formatShortDate(activeResult.expiresAt)}
                      </p>
                    ) : (
                      <p className="text-foreground-muted">
                        Masa aktif permanen (aman untuk poster cetak).
                      </p>
                    )}
                  </div>

                  {/* Official E-BIO QR Code Panel */}
                  <QrCodePanel url={activeResult.shortUrl} slug={activeResult.slug} />
                </div>
              </motion.div>
            ) : (
              <motion.div
                key="guide"
                initial={{ opacity: 0.95 }}
                animate={{ opacity: 1 }}
                className="border-border bg-surface space-y-4 rounded-2xl border p-5 shadow-[var(--shadow-card)]"
              >
                <div className="flex items-center gap-2.5">
                  <span className="border-navy-200 bg-navy-50 text-navy-700 flex size-9 items-center justify-center rounded-[10px] border">
                    <Sparkles className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="font-heading text-navy-900 text-base font-bold">
                      Siap Cetak untuk Poster &amp; Broadcast
                    </h2>
                    <p className="text-foreground-muted text-xs">
                      Otomatis dilengkapi QR Code hitam-putih beresolusi tinggi
                    </p>
                  </div>
                </div>

                <ul className="border-border text-foreground-muted space-y-2.5 border-t pt-4 text-sm">
                  <li className="flex items-start gap-2">
                    <span className="bg-navy-700 mt-1.5 size-1.5 shrink-0 rounded-full" />
                    <span>
                      QR Code memakai warna{" "}
                      <strong className="text-foreground">hitam standar</strong> di atas putih
                      dengan koreksi kesalahan level Q agar mudah dipindai di segala desain poster.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="bg-gold-600 mt-1.5 size-1.5 shrink-0 rounded-full" />
                    <span>
                      Alias otomatis tidak memakai karakter ambigu (
                      <code className="font-mono text-xs">0/O</code>,{" "}
                      <code className="font-mono text-xs">1/l/I</code>) supaya mudah diketik ulang
                      dari spanduk.
                    </span>
                  </li>
                  <li className="flex items-start gap-2">
                    <span className="bg-navy-700 mt-1.5 size-1.5 shrink-0 rounded-full" />
                    <span>
                      Tautan tetap aktif permanen kecuali Anda menetapkan tanggal kedaluwarsa.
                    </span>
                  </li>
                </ul>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Local Device History (`localStorage`) */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="text-navy-700 size-4" aria-hidden="true" />
            <h2 className="font-heading text-navy-900 text-lg font-bold">
              Baru Dibuat di Perangkat Ini
            </h2>
          </div>
          {recentLinks.length > 0 ? (
            <Button type="button" variant="ghost" size="sm" onClick={clearRecentLinks}>
              <Trash2 className="size-3.5" aria-hidden="true" />
              <span>Bersihkan Riwayat</span>
            </Button>
          ) : null}
        </div>

        {recentLinks.length === 0 ? (
          <EmptyState
            title="Belum ada tautan yang dibuat dari browser ini"
            description="Setiap tautan pendek yang Anda buat akan muncul di sini sementara agar mudah disalin ulang atau diunduh kembali QR Code-nya."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {recentLinks.map((item) => (
              <div
                key={item.slug}
                className="border-border bg-surface flex min-w-0 flex-col justify-between gap-3 rounded-2xl border p-4 shadow-[var(--shadow-card)]"
              >
                <div className="min-w-0 space-y-1">
                  {item.title ? (
                    <p className="font-heading text-navy-900 truncate text-sm font-bold">
                      {item.title}
                    </p>
                  ) : null}
                  <div className="flex min-w-0 items-center justify-between gap-2">
                    <a
                      href={item.shortUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-navy-900 hover:text-navy-700 min-w-0 flex-1 truncate font-mono text-sm font-semibold underline-offset-4 hover:underline"
                    >
                      {item.shortUrl.replace(/^https?:\/\//, "")}
                    </a>
                    <span className="text-foreground-muted shrink-0 font-mono text-[11px]">
                      /{item.slug}
                    </span>
                  </div>
                  <p className="text-foreground-muted truncate text-xs">{item.targetUrl}</p>
                </div>

                <div className="border-border flex flex-wrap items-center gap-2 border-t pt-3">
                  <CopyUrlButton
                    value={item.shortUrl}
                    label="Salin"
                    copiedLabel="Tersalin"
                    variant="secondary"
                    size="sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setActiveResult(item);
                      resultSectionRef.current?.scrollIntoView({
                        behavior: "smooth",
                        block: "nearest",
                      });
                    }}
                  >
                    <QrCode className="size-3.5" aria-hidden="true" />
                    <span>Tampilkan QR</span>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
