"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import {
  AlertCircle,
  Box,
  CalendarDays,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  ExternalLink,
  History,
  Info,
  LoaderCircle,
  MapPin,
  Minus,
  PackageCheck,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CopyUrlButton } from "@/components/shortener/copy-url-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge, type BadgeStatusKey } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import {
  ACCEPTED_IMAGE_FILE_INPUT,
  BROWSER_PROOFS_MAX_IMAGE_BYTES,
  compressImageInBrowser,
  ImageCompressionError,
  isAcceptedBrowserImageFile,
} from "@/lib/image-compress";
import {
  clearAllSavedFormData,
  parseExpiringRecord,
  PROFILE_STORAGE_KEY,
  PROFILE_TTL_MS,
  readExpiringRecord,
  readRawExpiringStorage,
  subscribeRequesterStorage,
  writeExpiringRecord,
} from "@/lib/requester-storage";
import {
  clearLastSubmission,
  isValidInventoryLoanResult,
  parseSubmissionCache,
  readRawSubmissionCache,
  saveLastSubmission,
  subscribeSubmissionCache,
} from "@/lib/submission-cache";
import { cn } from "@/lib/utils";
import type { FormOptionItem } from "@/modules/forms/types";
import type { CreateInventoryLoanResult } from "@/modules/inventory/service";
import {
  createDebouncedDateRangeRunner,
  isCompleteValidLoanDate,
  isValidLoanDateRange,
  type DebouncedDateRangeRunner,
} from "@/modules/inventory/date-range";
import {
  ITEM_CONDITION_LABELS,
  type CatalogItemView,
  type EffectiveLoanStatus,
  type InventoryPolicy,
  type PublicLoanView,
} from "@/modules/inventory/types";
import { formatHumanDateId } from "@/modules/tickets/message-template";

function saveRequesterProfile(patch: {
  department?: string;
  pjName?: string;
  pjWhatsapp?: string;
}) {
  const existing = readExpiringRecord(PROFILE_STORAGE_KEY, PROFILE_TTL_MS);
  writeExpiringRecord(PROFILE_STORAGE_KEY, { ...existing, ...patch });
}

function mapLoanStatusToBadge(status: EffectiveLoanStatus): BadgeStatusKey {
  switch (status) {
    case "pending_approval":
      return "menunggu";
    case "borrowed":
      return "dipinjam";
    case "overdue":
      return "terlambat";
    case "returned":
      return "dikembalikan";
    case "cancelled":
      return "dibatalkan";
  }
}

function formatKb(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

interface InventoryPortalProps {
  initialCatalog: CatalogItemView[];
  initialLoans: PublicLoanView[];
  departments: FormOptionItem[];
  policy: InventoryPolicy;
  todayWib: string;
}

type ActiveTab = "pinjam" | "kembali" | "riwayat";

export function InventoryPortal({
  initialCatalog,
  initialLoans,
  departments,
  policy,
  todayWib,
}: InventoryPortalProps) {
  const rawProfile = useSyncExternalStore(
    subscribeRequesterStorage,
    () => readRawExpiringStorage(PROFILE_STORAGE_KEY, PROFILE_TTL_MS),
    () => "",
  );
  const rememberedProfile = useMemo(() => {
    const parsed = parseExpiringRecord(rawProfile, PROFILE_TTL_MS);
    return {
      department: typeof parsed.department === "string" ? parsed.department : "",
      pjName: typeof parsed.pjName === "string" ? parsed.pjName : "",
      pjWhatsapp: typeof parsed.pjWhatsapp === "string" ? parsed.pjWhatsapp : "",
    };
  }, [rawProfile]);
  const [savedDataClearedMsg, setSavedDataClearedMsg] = useState<string | null>(null);

  const [tab, setTab] = useState<ActiveTab>("pinjam");

  // Catalog & date range availability state
  const [catalog, setCatalog] = useState<CatalogItemView[]>(initialCatalog);
  const [loans, setLoans] = useState<PublicLoanView[]>(initialLoans);
  const [borrowDate, setBorrowDate] = useState(todayWib);
  const [dueDate, setDueDate] = useState(todayWib);
  const [loadingAvailability, setLoadingAvailability] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");

  // Cart & loan form state
  const [cart, setCart] = useState<Record<number, number>>({});
  const [departmentInput, setDepartmentInput] = useState<string | null>(null);
  const [purpose, setPurpose] = useState("");
  const [borrowerNameInput, setBorrowerNameInput] = useState<string | null>(null);
  const [borrowerContactInput, setBorrowerContactInput] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [loanSubmitting, setLoanSubmitting] = useState(false);
  const [loanError, setLoanError] = useState<string | null>(null);
  const [loanResult, setLoanResult] = useState<CreateInventoryLoanResult | null>(null);

  const rawCachedLoanResult = useSyncExternalStore(
    subscribeSubmissionCache,
    () => readRawSubmissionCache("inventaris"),
    () => "",
  );
  const cachedLoanResult = useMemo(
    () => parseSubmissionCache(rawCachedLoanResult, isValidInventoryLoanResult),
    [rawCachedLoanResult],
  );
  const activeLoanResult = loanResult ?? cachedLoanResult;

  // Return tab state
  const [returnTicketCode, setReturnTicketCode] = useState("");
  const [returnPhoneLast4, setReturnPhoneLast4] = useState("");
  const [returnConditionNote, setReturnConditionNote] = useState("");
  const [compressedFile, setCompressedFile] = useState<File | null>(null);
  const [compressionInfo, setCompressionInfo] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [returnSubmitting, setReturnSubmitting] = useState(false);
  const [returnError, setReturnError] = useState<string | null>(null);
  const [returnSuccess, setReturnSuccess] = useState<{
    ticketCode: string;
    trackingPath?: string;
    message: string;
  } | null>(null);

  // History filter state
  const [historyStatus, setHistoryStatus] = useState("all");
  const [historyQuery, setHistoryQuery] = useState("");

  const successHeadingRef = useRef<HTMLHeadingElement>(null);
  const availabilityRunnerRef = useRef<DebouncedDateRangeRunner | null>(null);

  useEffect(() => {
    return () => {
      availabilityRunnerRef.current?.cancel();
    };
  }, []);

  const activeDepartment =
    departmentInput !== null
      ? departmentInput
      : departments.some((d) => d.value === rememberedProfile.department)
        ? rememberedProfile.department
        : "";
  const activeBorrowerName =
    borrowerNameInput !== null ? borrowerNameInput : rememberedProfile.pjName;
  const activeBorrowerContact =
    borrowerContactInput !== null ? borrowerContactInput : rememberedProfile.pjWhatsapp;

  const categories = useMemo(() => {
    const unique = [...new Set(catalog.map((i) => i.category))];
    return unique.sort((a, b) => a.localeCompare(b));
  }, [catalog]);

  const filteredCatalog = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return catalog.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (q) {
        const hay =
          `${item.name} ${item.category} ${item.description ?? ""} ${item.storageLocation ?? ""}`.toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [catalog, categoryFilter, searchQuery]);

  const cartItems = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([idStr, qty]) => {
        const item = catalog.find((c) => c.id === Number(idStr));
        return item ? { item, qty } : null;
      })
      .filter((entry): entry is { item: CatalogItemView; qty: number } => Boolean(entry));
  }, [cart, catalog]);

  const filteredHistory = useMemo(() => {
    const q = historyQuery.trim().toLowerCase();
    return loans.filter((loan) => {
      if (historyStatus !== "all" && loan.effectiveStatus !== historyStatus) return false;
      if (q) {
        const hay = [loan.ticketCode, loan.department ?? "", ...loan.items.map((i) => i.itemName)]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [loans, historyStatus, historyQuery]);

  async function refreshAvailability(nextBorrow: string, nextDue: string, signal?: AbortSignal) {
    if (!isValidLoanDateRange(nextBorrow, nextDue)) return;
    setLoadingAvailability(true);
    try {
      const qs = new URLSearchParams({ borrowDate: nextBorrow, dueDate: nextDue });
      const res = await fetch(`/api/inventory/catalog?${qs.toString()}`, {
        cache: "no-store",
        signal,
      });
      if (signal?.aborted) return;
      const data = (await res.json()) as { ok?: boolean; items?: CatalogItemView[] };
      if (signal?.aborted) return;
      if (res.ok && data.ok && data.items) {
        setCatalog(data.items);
        // Clamp cart quantities to updated availability
        setCart((prev) => {
          const clamped: Record<number, number> = {};
          for (const [idStr, qty] of Object.entries(prev)) {
            const found = data.items?.find((c) => c.id === Number(idStr));
            if (found && found.stockAvailable > 0) {
              clamped[found.id] = Math.min(qty, found.stockAvailable);
            }
          }
          return clamped;
        });
      }
    } catch {
      // Keep last known catalog state (including aborted stale fetches)
    } finally {
      if (!signal?.aborted) {
        setLoadingAvailability(false);
      }
    }
  }

  async function refreshHistory() {
    try {
      const res = await fetch("/api/inventory/history", { cache: "no-store" });
      const data = (await res.json()) as { ok?: boolean; loans?: PublicLoanView[] };
      if (res.ok && data.ok && data.loans) {
        setLoans(data.loans);
      }
    } catch {
      // Ignore transient refresh failure
    }
  }

  function handleDateChange(kind: "borrow" | "due", nextVal: string) {
    let nextBorrow = kind === "borrow" ? nextVal : borrowDate;
    let nextDue = kind === "due" ? nextVal : dueDate;
    if (
      isCompleteValidLoanDate(nextBorrow) &&
      isCompleteValidLoanDate(nextDue) &&
      nextDue < nextBorrow
    ) {
      if (kind === "borrow") nextDue = nextBorrow;
      else nextBorrow = nextDue;
    }
    setBorrowDate(nextBorrow);
    setDueDate(nextDue);
    setLoanError(null);

    if (!availabilityRunnerRef.current) {
      availabilityRunnerRef.current = createDebouncedDateRangeRunner(
        (bDate, dDate, signal) => refreshAvailability(bDate, dDate, signal),
        350,
      );
    }
    availabilityRunnerRef.current.schedule(nextBorrow, nextDue);
  }

  function setCartQty(item: CatalogItemView, nextQty: number) {
    setLoanError(null);
    setCart((prev) => {
      const clamped = Math.max(0, Math.min(nextQty, item.stockAvailable));
      const copy = { ...prev };
      if (clamped === 0) delete copy[item.id];
      else copy[item.id] = clamped;
      return copy;
    });
  }

  async function handleLoanSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoanError(null);

    if (!isValidLoanDateRange(borrowDate, dueDate)) {
      setLoanError(
        "Isi tanggal pinjam dan tanggal kembali dengan format tahun 4 digit yang valid.",
      );
      return;
    }
    if (cartItems.length === 0) {
      setLoanError("Pilih minimal satu barang dari katalog terlebih dahulu.");
      return;
    }
    if (!activeDepartment) {
      setLoanError("Pilih departemen pengaju terlebih dahulu.");
      return;
    }
    if (purpose.trim().length < 3) {
      setLoanError("Keperluan proker wajib diisi minimal 3 karakter.");
      return;
    }
    if (activeBorrowerName.trim().length < 2 || activeBorrowerContact.trim().length < 8) {
      setLoanError("Lengkapi nama dan nomor WhatsApp Penanggung Jawab.");
      return;
    }

    setLoanSubmitting(true);
    try {
      const res = await fetch("/api/inventory/loans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          department: activeDepartment,
          purpose: purpose.trim(),
          borrowDate,
          dueDate,
          borrowerName: activeBorrowerName.trim(),
          borrowerContact: activeBorrowerContact.trim(),
          note: note.trim(),
          items: cartItems.map((entry) => ({ itemId: entry.item.id, qty: entry.qty })),
          _hp: honeypot,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        result?: CreateInventoryLoanResult;
      };
      if (!res.ok || !data.ok || !data.result) {
        setLoanError(data.message ?? "Peminjaman belum dapat diproses.");
        // Refresh stock in case another committee just booked it
        if (res.status === 409) {
          void refreshAvailability(borrowDate, dueDate);
        }
        return;
      }

      saveRequesterProfile({
        department: activeDepartment,
        pjName: activeBorrowerName.trim(),
        pjWhatsapp: activeBorrowerContact.trim(),
      });
      saveLastSubmission("inventaris", data.result);
      setCart({});
      setPurpose("");
      setNote("");
      setLoanResult(data.result);
      void Promise.all([refreshAvailability(borrowDate, dueDate), refreshHistory()]);
      requestAnimationFrame(() => {
        successHeadingRef.current?.focus();
      });
    } catch {
      setLoanError("Koneksi terputus saat mengajukan peminjaman. Coba ulangi.");
    } finally {
      setLoanSubmitting(false);
    }
  }

  async function handlePhotoPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    setReturnError(null);
    if (!file) return;

    if (!isAcceptedBrowserImageFile(file)) {
      setReturnError("Pilih file gambar (JPG, PNG, WebP, atau HEIC iPhone) sebagai foto bukti.");
      return;
    }

    setCompressing(true);
    try {
      const originalSize = file.size;
      const compressed = await compressImageInBrowser(file, {
        maxDimension: 1440,
        targetBytes: 500 * 1024,
        maxOutputBytes: BROWSER_PROOFS_MAX_IMAGE_BYTES,
      });
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      const nextPreview = URL.createObjectURL(compressed);
      setCompressedFile(compressed);
      setPreviewUrl(nextPreview);
      setCompressionInfo(
        originalSize > compressed.size
          ? `Dikompres otomatis: ${formatKb(originalSize)} → ${formatKb(compressed.size)}`
          : `Siap diunggah (${formatKb(compressed.size)})`,
      );
    } catch (err) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setCompressedFile(null);
      setCompressionInfo(null);
      setReturnError(
        err instanceof ImageCompressionError
          ? err.message
          : "Gagal memproses foto. Pilih format JPEG/PNG atau ambil foto ulang.",
      );
    } finally {
      setCompressing(false);
    }
  }

  async function handleReturnSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setReturnError(null);
    setReturnSuccess(null);

    const normalizedTicketCode = returnTicketCode.trim().toUpperCase();
    if (!/^INV-\d{4,}$/.test(normalizedTicketCode)) {
      setReturnError("Masukkan kode tiket peminjaman yang valid (contoh: INV-0001).");
      return;
    }
    const normalizedLast4 = returnPhoneLast4.replace(/\D/g, "");
    if (!/^\d{4}$/.test(normalizedLast4)) {
      setReturnError("Masukkan tepat 4 digit terakhir nomor WhatsApp yang dipakai saat meminjam.");
      return;
    }
    if (!compressedFile) {
      setReturnError("Unggah foto bukti barang yang dikembalikan terlebih dahulu.");
      return;
    }

    setReturnSubmitting(true);
    try {
      const formData = new FormData();
      formData.set("ticketCode", normalizedTicketCode);
      formData.set("phoneLast4", normalizedLast4);
      formData.set("photo", compressedFile);
      formData.set("returnConditionNote", returnConditionNote.trim());
      formData.set("_hp", honeypot);

      const res = await fetch("/api/inventory/returns", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as {
        ok?: boolean;
        ticketCode?: string;
        trackingPath?: string;
        message?: string;
      };
      if (!res.ok || !data.ok) {
        setReturnError(data.message ?? "Gagal mencatat pengembalian barang.");
        return;
      }

      setReturnSuccess({
        ticketCode: data.ticketCode ?? normalizedTicketCode,
        trackingPath: data.trackingPath,
        message: data.message ?? "Pengembalian berhasil dicatat.",
      });
      setReturnTicketCode("");
      setReturnPhoneLast4("");
      setReturnConditionNote("");
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setCompressedFile(null);
      setCompressionInfo(null);
      void Promise.all([refreshAvailability(borrowDate, dueDate), refreshHistory()]);
    } catch {
      setReturnError("Koneksi terputus saat mengunggah foto bukti. Coba ulangi.");
    } finally {
      setReturnSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 3-Tab Mode Switcher */}
      <div
        role="tablist"
        aria-label="Mode layanan inventaris"
        className="border-border bg-surface grid grid-cols-1 gap-2 rounded-2xl border p-2 shadow-[var(--shadow-card)] sm:grid-cols-3"
      >
        {(
          [
            {
              key: "pinjam",
              label: "Katalog & Pinjam",
              badge:
                cartItems.length > 0 ? `${cartItems.length} dipilih` : `${catalog.length} barang`,
              icon: ShoppingBag,
            },
            {
              key: "kembali",
              label: "Kembalikan Barang",
              badge: "Verifikasi INV",
              icon: PackageCheck,
            },
            {
              key: "riwayat",
              label: "Riwayat Transaksi",
              badge: `${loans.length} catatan`,
              icon: History,
            },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.key)}
              className={cn(
                "flex min-h-12 items-center justify-between gap-2 rounded-xl px-3.5 py-2.5 text-left text-sm font-bold transition-colors",
                active
                  ? "bg-navy-900 text-white shadow-xs"
                  : "text-foreground hover:bg-surface-subtle",
              )}
            >
              <span className="inline-flex items-center gap-2">
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </span>
              <span
                className={cn(
                  "rounded-md px-2 py-0.5 font-mono text-[11px] font-semibold",
                  active ? "bg-gold-400 text-[#131313]" : "bg-surface-subtle text-foreground-muted",
                )}
              >
                {item.badge}
              </span>
            </button>
          );
        })}
      </div>

      {/* =====================================================================
          TAB 1: KATALOG & AJUKAN PEMINJAMAN
         ===================================================================== */}
      {tab === "pinjam" ? (
        activeLoanResult ? (
          <motion.section
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22 }}
            aria-label="Konfirmasi Peminjaman Berhasil"
          >
            <Card className="border-navy-200 overflow-hidden shadow-[var(--shadow-lift)]">
              <div className="bg-navy-900 px-5 py-5 text-white sm:px-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-start gap-3">
                    <span className="text-gold-400 flex size-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10">
                      <CheckCircle2 className="size-5" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-gold-400 font-mono text-xs font-semibold tracking-wider uppercase">
                        {activeLoanResult.ticket.loanStatus === "pending_approval"
                          ? "Menunggu Persetujuan PJ"
                          : "Peminjaman Aktif Tercatat"}
                      </p>
                      <h2
                        ref={successHeadingRef}
                        tabIndex={-1}
                        className="font-heading text-xl font-extrabold text-white outline-none sm:text-2xl"
                      >
                        Tiket {activeLoanResult.ticket.code} berhasil dibuat
                      </h2>
                    </div>
                  </div>
                  <CopyUrlButton
                    value={activeLoanResult.publicTrackingCode}
                    label="Salin Kode Lacak"
                    copiedLabel="Tersalin"
                    variant="gold"
                    size="sm"
                  />
                </div>
                <p className="text-navy-100/90 mt-3 text-sm leading-relaxed">
                  Simpan kode INV (
                  <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-white">
                    {activeLoanResult.ticket.code}
                  </code>
                  ) dan 4 digit terakhir WA untuk pengembalian. Simpan kode lacak{" "}
                  <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-white">
                    {activeLoanResult.publicTrackingCode}
                  </code>{" "}
                  untuk cek status, lalu kirim ke WA{" "}
                  <strong className="text-white">{activeLoanResult.cpName}</strong>.
                </p>
              </div>

              <CardContent className="space-y-5 p-5 sm:p-6">
                <dl className="border-border bg-surface-subtle/60 grid gap-3 rounded-xl border p-4 text-sm sm:grid-cols-3">
                  <div>
                    <dt className="text-foreground-muted text-xs font-medium">Keperluan</dt>
                    <dd className="text-navy-900 mt-0.5 font-semibold break-words">
                      {activeLoanResult.ticket.purpose}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-foreground-muted text-xs font-medium">Departemen</dt>
                    <dd className="text-navy-900 mt-0.5 font-semibold">
                      {activeLoanResult.ticket.department}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-foreground-muted text-xs font-medium">Jadwal Pinjam</dt>
                    <dd className="text-navy-900 mt-0.5 font-semibold">
                      {formatHumanDateId(activeLoanResult.ticket.borrowDate)} –{" "}
                      {formatHumanDateId(activeLoanResult.ticket.dueDate)}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
                  <Button asChild variant="gold" size="lg" className="w-full sm:w-auto sm:flex-1">
                    <a
                      href={activeLoanResult.whatsapp.waUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Send className="size-4" aria-hidden="true" />
                      <span>Kirim ke WA {activeLoanResult.cpName}</span>
                      <ExternalLink className="size-3.5 opacity-80" aria-hidden="true" />
                    </a>
                  </Button>
                  {loanResult !== null ? (
                    <CopyUrlButton
                      value={activeLoanResult.whatsapp.fullMessage}
                      label="Salin Pesan Lengkap"
                      copiedLabel="Pesan tersalin"
                      variant="default"
                      size="lg"
                      className="w-full sm:w-auto"
                    />
                  ) : (
                    <CopyUrlButton
                      value={activeLoanResult.whatsapp.waMessage}
                      label="Salin Pesan Singkat"
                      copiedLabel="Pesan tersalin"
                      variant="default"
                      size="lg"
                      className="w-full sm:w-auto"
                    />
                  )}
                  <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
                    <Link href={activeLoanResult.trackingPath}>
                      <Search className="size-4" aria-hidden="true" />
                      <span>Lacak Status</span>
                    </Link>
                  </Button>
                </div>

                {!activeLoanResult.whatsapp.hasCpNumber ? (
                  <div className="border-gold-400/70 bg-gold-50 text-foreground flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed">
                    <Info className="text-gold-800 mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <p>
                      Nomor WhatsApp CP belum diisi di Admin Panel. Tombol{" "}
                      <strong>Kirim ke WA</strong> akan membuka pemilih kontak WhatsApp dengan isi
                      pesan siap kirim.
                    </p>
                  </div>
                ) : null}

                <div className="space-y-2">
                  <h3 className="font-heading text-navy-900 text-sm font-bold">
                    {loanResult !== null
                      ? "Pratinjau Pesan WhatsApp"
                      : "Ringkasan Pesan WhatsApp (Non-PII)"}
                  </h3>
                  <pre className="border-border bg-background text-foreground max-h-72 overflow-y-auto rounded-xl border p-4 font-sans text-xs leading-relaxed break-words whitespace-pre-wrap sm:text-sm">
                    {loanResult !== null
                      ? activeLoanResult.whatsapp.fullMessage
                      : activeLoanResult.whatsapp.waMessage}
                  </pre>
                </div>

                <div className="border-border flex flex-wrap items-center justify-between gap-3 border-t pt-4">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      clearLastSubmission("inventaris");
                      setLoanResult(null);
                    }}
                  >
                    <RotateCcw className="size-4" aria-hidden="true" />
                    <span>Buat pengajuan baru</span>
                  </Button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoanResult(null);
                      setTab("riwayat");
                    }}
                    className="text-navy-700 text-xs font-semibold hover:underline"
                  >
                    Lihat Riwayat Transaksi
                  </button>
                </div>
              </CardContent>
            </Card>
          </motion.section>
        ) : (
          <div className="space-y-6">
            {/* Date Range Bar (drives dynamic stock availability) */}
            <Card className="shadow-[var(--shadow-card)]">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-heading text-navy-900 flex items-center gap-2 text-base font-bold tracking-tight">
                    <CalendarDays className="text-navy-700 size-4" aria-hidden="true" />
                    <span>1. Tentukan Jadwal Peminjaman</span>
                  </h2>
                  {loadingAvailability ? (
                    <span className="text-navy-700 inline-flex items-center gap-1.5 text-xs font-medium">
                      <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                      Mengecek stok...
                    </span>
                  ) : (
                    <span className="text-foreground-muted text-xs">
                      Maksimal {policy.maxLoanDays} hari ·{" "}
                      {policy.requireApproval ? "Butuh persetujuan PJ" : "Langsung aktif"}
                    </span>
                  )}
                </div>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="inv-borrow-date"
                    className="text-foreground block text-xs font-semibold"
                  >
                    Tanggal Pinjam <span className="text-destructive">*</span>
                  </label>
                  <Input
                    id="inv-borrow-date"
                    type="date"
                    min={todayWib}
                    max="2099-12-31"
                    value={borrowDate}
                    onChange={(e) => handleDateChange("borrow", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="inv-due-date"
                    className="text-foreground block text-xs font-semibold"
                  >
                    Tanggal Kembali <span className="text-destructive">*</span>
                  </label>
                  <Input
                    id="inv-due-date"
                    type="date"
                    min={isCompleteValidLoanDate(borrowDate) ? borrowDate : todayWib}
                    max="2099-12-31"
                    value={dueDate}
                    onChange={(e) => handleDateChange("due", e.target.value)}
                  />
                </div>
              </CardContent>
            </Card>

            {/* Catalog Explorer */}
            <section aria-labelledby="katalog-heading" className="space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 id="katalog-heading" className="font-heading text-navy-900 text-lg font-bold">
                    2. Pilih Barang dari Katalog
                  </h2>
                  <p className="text-foreground-muted text-xs">
                    Stok di bawah dihitung otomatis untuk tanggal{" "}
                    <strong className="text-foreground">{formatHumanDateId(borrowDate)}</strong> s/d{" "}
                    <strong className="text-foreground">{formatHumanDateId(dueDate)}</strong>.
                  </p>
                </div>
                <div className="relative w-full sm:max-w-xs">
                  <Search
                    className="text-foreground-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                    aria-hidden="true"
                  />
                  <Input
                    id="inv-catalog-search"
                    name="catalogSearch"
                    type="search"
                    placeholder="Cari proyektor, kabel, tripod..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9"
                    aria-label="Cari barang di katalog"
                  />
                </div>
              </div>

              {categories.length > 1 ? (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCategoryFilter("all")}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                      categoryFilter === "all"
                        ? "border-navy-700 bg-navy-700 text-white"
                        : "border-border bg-surface text-foreground-muted hover:bg-surface-subtle",
                    )}
                  >
                    Semua ({catalog.length})
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategoryFilter(cat)}
                      className={cn(
                        "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                        categoryFilter === cat
                          ? "border-navy-700 bg-navy-700 text-white"
                          : "border-border bg-surface text-foreground-muted hover:bg-surface-subtle",
                      )}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              ) : null}

              {filteredCatalog.length === 0 ? (
                <Card>
                  <CardContent className="text-foreground-muted p-8 text-center text-sm">
                    {catalog.length === 0
                      ? "Belum ada barang di katalog. Pengurus dapat menambahkannya lewat Admin Panel → Inventaris."
                      : "Tidak ada barang yang cocok dengan kata kunci atau kategori tersebut."}
                  </CardContent>
                </Card>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                  {filteredCatalog.map((item) => {
                    const selectedQty = cart[item.id] ?? 0;
                    const outOfStock = item.stockAvailable <= 0;

                    return (
                      <article
                        key={item.id}
                        className={cn(
                          "border-border bg-surface flex flex-col justify-between overflow-hidden rounded-2xl border shadow-[var(--shadow-card)] transition-all",
                          selectedQty > 0 ? "border-navy-700 ring-navy-700/20 ring-2" : "",
                          outOfStock ? "opacity-75" : "",
                        )}
                      >
                        <div>
                          {/* Visual Thumbnail */}
                          <div className="border-border bg-surface-subtle relative aspect-[16/9] w-full overflow-hidden border-b">
                            {item.photoUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={item.photoUrl}
                                alt={item.name}
                                loading="lazy"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <div className="text-navy-700 flex h-full w-full flex-col items-center justify-center gap-1.5">
                                <Box className="text-navy-700/45 size-9" aria-hidden="true" />
                                <span className="font-mono text-[11px] font-semibold uppercase">
                                  {item.category}
                                </span>
                              </div>
                            )}
                            <span className="bg-surface/95 text-navy-900 border-border absolute top-2.5 left-2.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold">
                              {item.category}
                            </span>
                            <span
                              className={cn(
                                "absolute top-2.5 right-2.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold",
                                outOfStock
                                  ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]"
                                  : "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]",
                              )}
                            >
                              {outOfStock
                                ? "Habis di tgl ini"
                                : `Tersedia ${item.stockAvailable}/${item.stockTotal}`}
                            </span>
                          </div>

                          <div className="space-y-2 p-4">
                            <h3 className="font-heading text-navy-900 text-base font-bold">
                              {item.name}
                            </h3>
                            {item.description ? (
                              <p className="text-foreground-muted line-clamp-2 text-xs leading-relaxed">
                                {item.description}
                              </p>
                            ) : null}
                            <div className="text-foreground-muted flex flex-wrap items-center gap-2 text-[11px] font-medium">
                              <span className="border-border bg-surface-subtle rounded border px-2 py-0.5">
                                Kondisi: {ITEM_CONDITION_LABELS[item.condition]}
                              </span>
                              {item.storageLocation ? (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="size-3" aria-hidden="true" />
                                  {item.storageLocation}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </div>

                        <div className="border-border flex items-center justify-between gap-2 border-t px-4 py-3">
                          {selectedQty === 0 ? (
                            <Button
                              type="button"
                              variant={outOfStock ? "outline" : "default"}
                              size="sm"
                              disabled={outOfStock}
                              onClick={() => setCartQty(item, 1)}
                              className="w-full"
                            >
                              <Plus className="size-4" aria-hidden="true" />
                              <span>
                                {outOfStock ? "Tidak Tersedia" : "Tambah ke Daftar Pinjam"}
                              </span>
                            </Button>
                          ) : (
                            <div className="flex w-full items-center justify-between gap-2">
                              <span className="text-navy-900 text-xs font-bold">
                                Dipilih ({selectedQty})
                              </span>
                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  aria-label={`Kurangi jumlah ${item.name}`}
                                  onClick={() => setCartQty(item, selectedQty - 1)}
                                  className="size-9"
                                >
                                  <Minus className="size-3.5" aria-hidden="true" />
                                </Button>
                                <span className="min-w-7 text-center font-mono text-sm font-bold">
                                  {selectedQty}
                                </span>
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  aria-label={`Tambah jumlah ${item.name}`}
                                  disabled={selectedQty >= item.stockAvailable}
                                  onClick={() => setCartQty(item, selectedQty + 1)}
                                  className="size-9"
                                >
                                  <Plus className="size-3.5" aria-hidden="true" />
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Checkout / Borrower Details Form */}
            <Card className="border-navy-200 shadow-[var(--shadow-card)]">
              <CardHeader className="border-border border-b pb-4">
                <h2 className="font-heading text-navy-900 flex items-center gap-2 text-lg font-bold tracking-tight">
                  <ClipboardList className="text-navy-700 size-5" aria-hidden="true" />
                  <span>3. Data Peminjam &amp; Ringkasan</span>
                </h2>
                <CardDescription>
                  Lengkapi keperluan kegiatan dan identitas PJ untuk menerbitkan tiket{" "}
                  <span className="font-mono font-semibold">INV</span>.
                </CardDescription>
              </CardHeader>
              <CardContent className="p-5 sm:p-6">
                <form onSubmit={handleLoanSubmit} noValidate className="space-y-5">
                  {/* Hidden honeypot */}
                  <div className="sr-only" aria-hidden="true">
                    <label htmlFor="inv-hp">Biarkan kosong</label>
                    <input
                      id="inv-hp"
                      name="_hp"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={honeypot}
                      onChange={(e) => setHoneypot(e.target.value)}
                    />
                  </div>

                  {/* Selected Cart Summary */}
                  <div className="border-border bg-surface-subtle/60 space-y-2.5 rounded-xl border p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-navy-900 text-xs font-bold uppercase">
                        Barang yang Akan Dipinjam ({cartItems.length})
                      </p>
                      <span className="text-foreground-muted font-mono text-[11px]">
                        {formatHumanDateId(borrowDate)} – {formatHumanDateId(dueDate)}
                      </span>
                    </div>
                    {cartItems.length === 0 ? (
                      <p className="text-foreground-muted text-xs">
                        Belum ada barang dipilih. Klik tombol <strong>Tambah</strong> pada kartu
                        katalog di atas.
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {cartItems.map(({ item, qty }) => (
                          <li
                            key={item.id}
                            className="border-border bg-surface flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                          >
                            <span className="font-semibold">
                              {item.name} <span className="text-navy-700 font-mono">({qty}x)</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setCartQty(item, 0)}
                              className="text-destructive inline-flex items-center gap-1 font-semibold hover:underline"
                            >
                              <Trash2 className="size-3" aria-hidden="true" />
                              <span>Hapus</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  {loanError ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3.5 text-sm font-medium text-[var(--status-danger-fg)]"
                    >
                      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      <span>{loanError}</span>
                    </div>
                  ) : null}

                  {/* Department Tiles */}
                  <fieldset className="space-y-2">
                    <legend className="text-foreground text-sm font-semibold">
                      Departemen Pengaju <span className="text-destructive">*</span>
                    </legend>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {departments.map((dept) => {
                        const checked = activeDepartment === dept.value;
                        return (
                          <label
                            key={dept.value}
                            className={cn(
                              "has-[:focus-visible]:outline-navy-700 has-[:focus-visible]:ring-navy-700 flex min-h-11 min-w-0 cursor-pointer items-center justify-between gap-1.5 rounded-[10px] border px-2.5 py-2 text-[13px] font-medium transition-all select-none has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 sm:px-3 sm:text-sm",
                              checked
                                ? "border-navy-700 bg-navy-50 text-navy-900 font-semibold"
                                : "border-border-strong/70 bg-surface text-foreground hover:border-navy-400",
                            )}
                          >
                            <input
                              type="radio"
                              name="inv-department"
                              value={dept.value}
                              checked={checked}
                              onChange={() => setDepartmentInput(dept.value)}
                              className="sr-only"
                            />
                            <span className="min-w-0 flex-1 truncate">{dept.label}</span>
                            <span
                              aria-hidden="true"
                              className={cn(
                                "flex size-4 shrink-0 items-center justify-center rounded-full border",
                                checked
                                  ? "border-navy-700 bg-navy-700 text-white"
                                  : "border-border-strong bg-surface",
                              )}
                            >
                              {checked ? <Check className="size-2.5 stroke-[3]" /> : null}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5 sm:col-span-2">
                      <label
                        htmlFor="inv-purpose"
                        className="text-foreground block text-sm font-semibold"
                      >
                        Keperluan / Nama Proker <span className="text-destructive">*</span>
                      </label>
                      <Input
                        id="inv-purpose"
                        type="text"
                        placeholder="Contoh: Seminar Nasional Beasiswa PENS / Rapat Pleno"
                        value={purpose}
                        onChange={(e) => setPurpose(e.target.value)}
                        maxLength={200}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="inv-pj-name"
                        className="text-foreground block text-sm font-semibold"
                      >
                        Nama Penanggung Jawab (PJ) <span className="text-destructive">*</span>
                      </label>
                      <Input
                        id="inv-pj-name"
                        type="text"
                        autoComplete="name"
                        placeholder="Contoh: Rina Kartika"
                        value={activeBorrowerName}
                        onChange={(e) => setBorrowerNameInput(e.target.value)}
                        maxLength={100}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="inv-pj-wa"
                        className="text-foreground block text-sm font-semibold"
                      >
                        Nomor WhatsApp PJ <span className="text-destructive">*</span>
                      </label>
                      <Input
                        id="inv-pj-wa"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="Contoh: 081234567890"
                        value={activeBorrowerContact}
                        onChange={(e) => setBorrowerContactInput(e.target.value)}
                        maxLength={20}
                      />
                    </div>

                    <div className="space-y-1.5 sm:col-span-2">
                      <label
                        htmlFor="inv-note"
                        className="text-foreground block text-sm font-semibold"
                      >
                        Catatan Tambahan (Opsional)
                      </label>
                      <Textarea
                        id="inv-note"
                        placeholder="Contoh: Akan diambil hari Jumat jam 15.00 di Sekretariat..."
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        maxLength={400}
                        className="min-h-20"
                      />
                    </div>
                  </div>

                  <p className="text-foreground-muted text-xs">
                    Kontak dan foto bukti hanya dilihat pengurus.{" "}
                    <Link href="/privasi" className="text-navy-700 font-semibold hover:underline">
                      Kebijakan Privasi
                    </Link>
                  </p>

                  <div className="border-border flex flex-col gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <button
                        type="button"
                        onClick={() => {
                          clearAllSavedFormData();
                          setDepartmentInput("");
                          setBorrowerNameInput("");
                          setBorrowerContactInput("");
                          setPurpose("");
                          setNote("");
                          setLoanResult(null);
                          setSavedDataClearedMsg("Data tersimpan di browser telah dihapus.");
                        }}
                        className="text-foreground-muted hover:text-destructive inline-flex items-center gap-1 font-semibold transition-colors"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        <span>Hapus data tersimpan</span>
                      </button>
                      {savedDataClearedMsg ? (
                        <span
                          role="status"
                          className="font-semibold text-[var(--status-success-fg)]"
                        >
                          {savedDataClearedMsg}
                        </span>
                      ) : null}
                    </div>
                    <Button
                      type="submit"
                      variant="gold"
                      size="lg"
                      disabled={loanSubmitting || cartItems.length === 0}
                      className="w-full sm:w-auto"
                    >
                      {loanSubmitting ? (
                        <>
                          <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                          <span>Memproses Peminjaman...</span>
                        </>
                      ) : (
                        <>
                          <Send className="size-4" aria-hidden="true" />
                          <span>Ajukan Peminjaman</span>
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        )
      ) : null}

      {/* =====================================================================
          TAB 2: KEMBALIKAN BARANG (VERIFIKASI D2 TANPA DAFTAR PINJAMAN ORANG LAIN)
         ===================================================================== */}
      {tab === "kembali" ? (
        <Card className="shadow-[var(--shadow-card)]">
          <CardHeader className="border-border border-b">
            <h2 className="font-heading text-navy-900 flex items-center gap-2 text-lg font-bold tracking-tight">
              <PackageCheck className="text-navy-700 size-5" aria-hidden="true" />
              <span>Konfirmasi Pengembalian Barang</span>
            </h2>
            <CardDescription>
              Masukkan kode tiket peminjaman, 4 digit terakhir nomor WA peminjam, dan foto bukti
              pengembalian.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6 p-5 sm:p-6">
            {returnSuccess ? (
              <div
                role="status"
                className="space-y-2 rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] p-4 text-sm text-[var(--status-success-fg)]"
              >
                <p className="flex items-center gap-2 font-bold">
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  <span>{returnSuccess.message}</span>
                </p>
                <p className="text-xs">
                  Stok barang otomatis tersedia kembali untuk panitia lain.
                  {returnSuccess.trackingPath ? (
                    <>
                      {" "}
                      <Link href={returnSuccess.trackingPath} className="font-bold underline">
                        Lihat status tiket {returnSuccess.ticketCode}
                      </Link>
                    </>
                  ) : null}
                </p>
              </div>
            ) : null}

            {returnError ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3.5 text-sm font-medium text-[var(--status-danger-fg)]"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{returnError}</span>
              </div>
            ) : null}

            <form onSubmit={handleReturnSubmit} className="space-y-5">
              <div className="border-border bg-surface-subtle/50 space-y-4 rounded-xl border p-4">
                <div className="border-border bg-surface space-y-3 rounded-xl border p-3.5">
                  <p className="text-foreground text-sm font-semibold">
                    1. Verifikasi Peminjam <span className="text-destructive">*</span>
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="return-ticket-code"
                        className="text-foreground block text-xs font-semibold"
                      >
                        Kode Tiket (contoh: INV-0001) <span className="text-destructive">*</span>
                      </label>
                      <Input
                        id="return-ticket-code"
                        type="text"
                        autoComplete="off"
                        placeholder="INV-0001"
                        value={returnTicketCode}
                        onChange={(e) => setReturnTicketCode(e.target.value.toUpperCase())}
                        maxLength={20}
                        className="font-mono uppercase"
                        required
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="return-phone-last4"
                        className="text-foreground block text-xs font-semibold"
                      >
                        4 Digit Terakhir Nomor WA <span className="text-destructive">*</span>
                      </label>
                      <Input
                        id="return-phone-last4"
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        placeholder="Contoh: 7890"
                        value={returnPhoneLast4}
                        onChange={(e) =>
                          setReturnPhoneLast4(e.target.value.replace(/\D/g, "").slice(0, 4))
                        }
                        maxLength={4}
                        className="font-mono tracking-widest"
                        required
                      />
                    </div>
                  </div>
                  <p className="text-foreground-muted text-xs">
                    Jika nomor WA sudah tidak tersedia, minta PJ Inventaris menandai pengembalian di
                    Admin Panel.
                  </p>
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="return-photo-input"
                    className="text-foreground block text-sm font-semibold"
                  >
                    2. Foto Bukti Pengembalian <span className="text-destructive">*</span>
                  </label>
                  <label
                    htmlFor="return-photo-input"
                    className="border-border-strong bg-surface hover:border-navy-700 has-[:focus-visible]:border-navy-700 has-[:focus-visible]:outline-navy-700 has-[:focus-visible]:ring-navy-700 flex min-h-24 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
                  >
                    <input
                      id="return-photo-input"
                      type="file"
                      accept={ACCEPTED_IMAGE_FILE_INPUT}
                      onChange={handlePhotoPick}
                      className="sr-only"
                    />
                    {compressing ? (
                      <span className="text-navy-700 inline-flex items-center gap-2 text-xs font-semibold">
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                        Mengompres foto di browser...
                      </span>
                    ) : (
                      <>
                        <Camera className="text-navy-700 size-6" aria-hidden="true" />
                        <span className="text-navy-900 text-xs font-bold">
                          {compressedFile
                            ? "Ganti Foto Bukti"
                            : "Ketuk untuk Ambil / Pilih Foto Bukti"}
                        </span>
                        {compressionInfo ? (
                          <span className="font-mono text-[11px] font-semibold text-[var(--status-success-fg)]">
                            {compressionInfo}
                          </span>
                        ) : null}
                      </>
                    )}
                  </label>

                  {previewUrl ? (
                    <div className="border-border bg-surface overflow-hidden rounded-xl border p-2">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={previewUrl}
                        alt="Pratinjau foto bukti pengembalian"
                        className="max-h-56 w-full rounded-lg object-contain"
                      />
                    </div>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="return-condition-note"
                    className="text-foreground block text-sm font-semibold"
                  >
                    3. Catatan Kondisi Barang (Opsional)
                  </label>
                  <Textarea
                    id="return-condition-note"
                    placeholder="Contoh: Semua barang lengkap dan berfungsi normal."
                    value={returnConditionNote}
                    onChange={(e) => setReturnConditionNote(e.target.value)}
                    maxLength={400}
                    className="min-h-20"
                  />
                </div>

                <p className="text-foreground-muted text-xs">
                  Kontak dan foto bukti hanya dilihat pengurus.{" "}
                  <Link href="/privasi" className="text-navy-700 font-semibold hover:underline">
                    Kebijakan Privasi
                  </Link>
                </p>

                <Button
                  type="submit"
                  variant="default"
                  size="lg"
                  disabled={
                    returnSubmitting ||
                    compressing ||
                    !compressedFile ||
                    !/^INV-\d{4,}$/i.test(returnTicketCode.trim()) ||
                    !/^\d{4}$/.test(returnPhoneLast4.trim())
                  }
                  className="w-full sm:w-auto"
                >
                  {returnSubmitting ? (
                    <>
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      <span>Mengunggah &amp; Menyimpan...</span>
                    </>
                  ) : (
                    <>
                      <PackageCheck className="size-4" aria-hidden="true" />
                      <span>Konfirmasi Pengembalian</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* =====================================================================
          TAB 3: RIWAYAT TRANSAKSI PUBLIK (FILTER & ZERO PII)
         ===================================================================== */}
      {tab === "riwayat" ? (
        <Card className="shadow-[var(--shadow-card)]">
          <CardHeader className="border-border border-b">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="font-heading text-navy-900 text-lg font-bold tracking-tight">
                  Riwayat Transaksi Inventaris
                </h2>
                <CardDescription>
                  Status peminjaman terbaru. Demi privasi, nama peminjam, keperluan, nomor kontak,
                  tautan lacak, dan foto bukti hanya dapat diakses pengurus di Admin Panel.
                </CardDescription>
              </div>
              <div className="relative w-full sm:max-w-xs">
                <Search
                  className="text-foreground-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                  aria-hidden="true"
                />
                <Input
                  id="inv-history-search"
                  name="historySearch"
                  type="search"
                  placeholder="Cari kode INV, departemen, barang..."
                  value={historyQuery}
                  onChange={(e) => setHistoryQuery(e.target.value)}
                  className="pl-9"
                  aria-label="Cari riwayat transaksi"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 pt-2">
              {(
                [
                  { key: "all", label: "Semua" },
                  { key: "borrowed", label: "Dipinjam" },
                  { key: "overdue", label: "Terlambat" },
                  { key: "returned", label: "Dikembalikan" },
                  { key: "pending_approval", label: "Menunggu" },
                  { key: "cancelled", label: "Dibatalkan" },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setHistoryStatus(f.key)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                    historyStatus === f.key
                      ? "border-navy-700 bg-navy-700 text-white"
                      : "border-border bg-surface text-foreground-muted hover:bg-surface-subtle",
                  )}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="p-4 sm:p-6">
            {filteredHistory.length === 0 ? (
              <div className="border-border bg-surface-subtle/50 text-foreground-muted rounded-xl border p-8 text-center text-sm">
                Belum ada riwayat transaksi yang sesuai filter ini.
              </div>
            ) : (
              <div className="space-y-3">
                {filteredHistory.map((loan) => (
                  <article
                    key={loan.id}
                    className="border-border bg-surface flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="border-navy-200 bg-navy-50 text-navy-900 rounded border px-2 py-0.5 font-mono text-xs font-bold">
                          {loan.ticketCode}
                        </span>
                        <StatusBadge status={mapLoanStatusToBadge(loan.effectiveStatus)} />
                        {loan.department ? (
                          <span className="text-foreground-muted text-xs font-semibold">
                            {loan.department}
                          </span>
                        ) : null}
                      </div>
                      <h3 className="text-navy-900 text-sm font-bold break-words">
                        {loan.items.map((i) => `${i.itemName} (${i.qty}x)`).join(" · ") ||
                          "Peminjaman Inventaris"}
                      </h3>
                    </div>

                    <div className="text-foreground-muted shrink-0 text-xs sm:text-right">
                      <p>
                        {formatHumanDateId(loan.borrowDate)} – {formatHumanDateId(loan.dueDate)}
                      </p>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
