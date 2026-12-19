"use client";

import {
  AlertCircle,
  Ban,
  Box,
  Camera,
  CheckCircle2,
  ExternalLink,
  Image as ImageIcon,
  LoaderCircle,
  PackageCheck,
  Pencil,
  Plus,
  Save,
  Search,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge, type BadgeStatusKey } from "@/components/ui/status-badge";
import { Textarea } from "@/components/ui/textarea";
import {
  ACCEPTED_IMAGE_FILE_INPUT,
  BROWSER_CATALOG_MAX_IMAGE_BYTES,
  compressImageInBrowser,
  ImageCompressionError,
  isAcceptedBrowserImageFile,
} from "@/lib/image-compress";
import { fetchJsonWithFeedback, UPLOAD_FETCH_TIMEOUT_MS } from "@/lib/client-fetch";
import { useScrollToFeedback } from "@/lib/use-feedback-scroll";
import { cn } from "@/lib/utils";
import {
  ITEM_CONDITION_LABELS,
  type AdminLoanView,
  type CatalogItemView,
  type EffectiveLoanStatus,
  type InventoryPolicy,
} from "@/modules/inventory/types";
import { formatHumanDateId, formatPhoneForDisplay } from "@/modules/tickets/message-template";
import type { ItemCondition } from "@/types";

interface InventoryManagerProps {
  initialItems: CatalogItemView[];
  initialLoans: AdminLoanView[];
  initialPolicy: InventoryPolicy;
  isSuperAdmin?: boolean;
  initialTab?: "catalog" | "loans" | "policy";
  initialLoanFilter?: string;
}

function mapLoanStatus(status: EffectiveLoanStatus): BadgeStatusKey {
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

export function InventoryManager({
  initialItems,
  initialLoans,
  initialPolicy,
  isSuperAdmin = false,
  initialTab = "catalog",
  initialLoanFilter = "all",
}: InventoryManagerProps) {
  const [tab, setTab] = useState<"catalog" | "loans" | "policy">(initialTab);
  const [items, setItems] = useState<CatalogItemView[]>(initialItems);
  const [loans, setLoans] = useState<AdminLoanView[]>(initialLoans);
  const [policy, setPolicy] = useState<InventoryPolicy>(initialPolicy);

  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [feedbackSeq, setFeedbackSeq] = useState(0);
  const feedbackRef = useScrollToFeedback<HTMLDivElement>(feedbackSeq, { block: "center" });
  const [busyKey, setBusyKey] = useState<string | null>(null);

  function showFeedback(next: { kind: "ok" | "error"; text: string }) {
    setFeedback(next);
    setFeedbackSeq((n) => n + 1);
  }

  // Add / Edit item form state
  const [editingItem, setEditingItem] = useState<CatalogItemView | null>(null);
  const [showItemForm, setShowItemForm] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [storageLocation, setStorageLocation] = useState("");
  const [stockTotal, setStockTotal] = useState(1);
  const [condition, setCondition] = useState<ItemCondition>("baik");
  const [active, setActive] = useState(true);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  // Loan filters & proof lightbox state
  const [loanFilter, setLoanFilter] = useState(initialLoanFilter);
  const [loanQuery, setLoanQuery] = useState("");
  const [confirmCancelLoanId, setConfirmCancelLoanId] = useState<number | null>(null);
  const [proofModal, setProofModal] = useState<{ code: string; url: string } | null>(null);
  const proofDialogRef = useRef<HTMLDialogElement>(null);

  const overdueCount = useMemo(
    () => loans.filter((l) => l.effectiveStatus === "overdue").length,
    [loans],
  );
  const pendingCount = useMemo(
    () => loans.filter((l) => l.effectiveStatus === "pending_approval").length,
    [loans],
  );

  const filteredLoans = useMemo(() => {
    const q = loanQuery.trim().toLowerCase();
    return loans.filter((loan) => {
      if (loanFilter !== "all" && loan.effectiveStatus !== loanFilter) return false;
      if (q) {
        const hay = [
          loan.ticketCode,
          loan.purpose,
          loan.department ?? "",
          loan.borrowerName ?? "",
          ...loan.items.map((i) => i.itemName),
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      }
      return true;
    });
  }, [loans, loanFilter, loanQuery]);

  function openCreateForm() {
    setEditingItem(null);
    setName("");
    setCategory("");
    setDescription("");
    setStorageLocation("");
    setStockTotal(1);
    setCondition("baik");
    setActive(true);
    setPhotoFile(null);
    setRemovePhoto(false);
    setShowItemForm(true);
    setFeedback(null);
  }

  function openEditForm(item: CatalogItemView) {
    setEditingItem(item);
    setName(item.name);
    setCategory(item.category);
    setDescription(item.description ?? "");
    setStorageLocation(item.storageLocation ?? "");
    setStockTotal(item.stockTotal);
    setCondition(item.condition);
    setActive(item.active);
    setPhotoFile(null);
    setRemovePhoto(false);
    setShowItemForm(true);
    setFeedback(null);
  }

  async function refreshAll() {
    const [itemsRes, loansRes] = await Promise.all([
      fetch("/api/admin/inventory/items", { cache: "no-store" }),
      fetch("/api/admin/inventory/loans", { cache: "no-store" }),
    ]);
    const itemsData = (await itemsRes.json()) as { ok?: boolean; items?: CatalogItemView[] };
    const loansData = (await loansRes.json()) as { ok?: boolean; loans?: AdminLoanView[] };
    if (itemsData.ok && itemsData.items) setItems(itemsData.items);
    if (loansData.ok && loansData.loans) setLoans(loansData.loans);
  }

  async function handleItemPhotoPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isAcceptedBrowserImageFile(file)) {
      showFeedback({
        kind: "error",
        text: "Format foto katalog harus JPG, PNG, WebP, atau HEIC iPhone.",
      });
      return;
    }
    try {
      const compressed = await compressImageInBrowser(file, {
        maxDimension: 1200,
        targetBytes: 400 * 1024,
        maxOutputBytes: BROWSER_CATALOG_MAX_IMAGE_BYTES,
      });
      setPhotoFile(compressed);
      setRemovePhoto(false);
    } catch (err) {
      setPhotoFile(null);
      showFeedback({
        kind: "error",
        text:
          err instanceof ImageCompressionError
            ? err.message
            : "Gagal memproses foto katalog. Pilih format JPEG/PNG atau ambil foto ulang.",
      });
    }
  }

  async function handleSaveItem(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busyKey) return;
    setBusyKey("save-item");
    setFeedback(null);

    try {
      const formData = new FormData();
      formData.set("name", name.trim());
      formData.set("category", category.trim());
      formData.set("description", description.trim());
      formData.set("storageLocation", storageLocation.trim());
      formData.set("stockTotal", String(stockTotal));
      formData.set("condition", condition);
      formData.set("active", String(active));
      if (photoFile) formData.set("photo", photoFile);
      if (removePhoto) formData.set("removePhoto", "true");

      const endpoint = editingItem
        ? `/api/admin/inventory/items/${editingItem.id}`
        : "/api/admin/inventory/items";
      const method = editingItem ? "PATCH" : "POST";

      const res = await fetchJsonWithFeedback<{ ok?: boolean; message?: string }>(
        endpoint,
        { method, body: formData },
        {
          timeoutMs: UPLOAD_FETCH_TIMEOUT_MS,
          fallbackErrorMessage: "Gagal menyimpan data barang.",
          networkErrorMessage: "Koneksi gagal saat menyimpan barang.",
        },
      );
      if (!res.ok) {
        showFeedback({ kind: "error", text: res.message });
        return;
      }

      setShowItemForm(false);
      setEditingItem(null);
      showFeedback({ kind: "ok", text: res.data.message ?? "Barang tersimpan." });
      await refreshAll();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleToggleActive(item: CatalogItemView) {
    if (busyKey) return;
    setBusyKey(`toggle:${item.id}`);
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{ ok?: boolean; message?: string }>(
        `/api/admin/inventory/items/${item.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active: !item.active }),
        },
        {
          fallbackErrorMessage: "Gagal mengubah status barang.",
          networkErrorMessage: "Koneksi gagal saat mengubah status barang.",
        },
      );
      if (!res.ok) {
        showFeedback({ kind: "error", text: res.message });
        return;
      }
      showFeedback({
        kind: "ok",
        text: `${item.name} sekarang ${!item.active ? "Aktif di katalog" : "Dinonaktifkan"}.`,
      });
      await refreshAll();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteItem(itemId: number) {
    if (busyKey) return;
    setBusyKey(`delete:${itemId}`);
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{ ok?: boolean; message?: string }>(
        `/api/admin/inventory/items/${itemId}`,
        { method: "DELETE" },
        {
          fallbackErrorMessage: "Barang tidak dapat dihapus.",
          networkErrorMessage: "Koneksi gagal saat menghapus barang.",
        },
      );
      if (!res.ok) {
        showFeedback({ kind: "error", text: res.message });
        return;
      }
      setConfirmDeleteId(null);
      showFeedback({ kind: "ok", text: res.data.message ?? "Barang dihapus." });
      await refreshAll();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleLoanAction(loanId: number, action: "approve" | "mark_returned" | "cancel") {
    if (busyKey) return;
    setBusyKey(`loan:${loanId}:${action}`);
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{ ok?: boolean; message?: string }>(
        `/api/admin/inventory/loans/${loanId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action }),
        },
        {
          fallbackErrorMessage: "Gagal memperbarui status pinjaman.",
          networkErrorMessage: "Koneksi gagal saat memperbarui status pinjaman.",
        },
      );
      if (!res.ok) {
        showFeedback({ kind: "error", text: res.message });
        return;
      }
      setConfirmCancelLoanId(null);
      showFeedback({ kind: "ok", text: res.data.message ?? "Status pinjaman diperbarui." });
      await refreshAll();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleViewProof(loan: AdminLoanView) {
    if (busyKey) return;
    setBusyKey(`proof:${loan.id}`);
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        signedUrl?: string;
        message?: string;
      }>(
        `/api/admin/inventory/loans/${loan.id}/proof`,
        { cache: "no-store" },
        {
          fallbackErrorMessage: "Gagal memuat foto bukti.",
          networkErrorMessage: "Koneksi gagal saat memuat foto bukti.",
        },
      );
      if (!res.ok || !res.data.signedUrl) {
        showFeedback({ kind: "error", text: !res.ok ? res.message : "Gagal memuat foto bukti." });
        return;
      }
      setProofModal({ code: loan.ticketCode, url: res.data.signedUrl });
      requestAnimationFrame(() => {
        proofDialogRef.current?.showModal();
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleSavePolicy(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busyKey) return;
    setBusyKey("save-policy");
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{ ok?: boolean; message?: string }>(
        "/api/admin/inventory/policy",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(policy),
        },
        {
          fallbackErrorMessage: "Gagal menyimpan kebijakan.",
          networkErrorMessage: "Koneksi gagal saat menyimpan kebijakan.",
        },
      );
      if (!res.ok) {
        showFeedback({ kind: "error", text: res.message });
        return;
      }
      showFeedback({ kind: "ok", text: res.data.message ?? "Kebijakan tersimpan." });
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {feedback ? (
        <div
          ref={feedbackRef}
          tabIndex={-1}
          role={feedback.kind === "error" ? "alert" : "status"}
          aria-live={feedback.kind === "error" ? "assertive" : "polite"}
          className={cn(
            "flex scroll-mt-36 scroll-mb-12 items-start gap-2.5 rounded-xl border p-3.5 text-sm font-medium outline-none focus-visible:outline-2 focus-visible:outline-offset-2",
            feedback.kind === "error"
              ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)] focus-visible:outline-[var(--status-danger-fg)]"
              : "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)] focus-visible:outline-[var(--status-success-fg)]",
          )}
        >
          {feedback.kind === "error" ? (
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          )}
          <span className="break-words">{feedback.text}</span>
        </div>
      ) : null}

      {/* Admin Sub-tabs */}
      <div className="border-border bg-surface grid grid-cols-1 gap-2 rounded-2xl border p-2 sm:grid-cols-3">
        <button
          type="button"
          onClick={() => setTab("catalog")}
          className={cn(
            "flex min-h-11 items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-sm font-bold transition-colors",
            tab === "catalog"
              ? "bg-navy-900 text-white"
              : "text-foreground hover:bg-surface-subtle",
          )}
        >
          <span className="inline-flex items-center gap-2">
            <Box className="size-4" aria-hidden="true" />
            <span>Katalog Barang</span>
          </span>
          <span className="font-mono text-xs opacity-80">{items.length}</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("loans")}
          className={cn(
            "flex min-h-11 items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-sm font-bold transition-colors",
            tab === "loans" ? "bg-navy-900 text-white" : "text-foreground hover:bg-surface-subtle",
          )}
        >
          <span className="inline-flex items-center gap-2">
            <PackageCheck className="size-4" aria-hidden="true" />
            <span>Peminjaman &amp; Bukti</span>
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-xs">
            {overdueCount > 0 ? (
              <span className="rounded bg-[var(--status-danger-fg)] px-1.5 py-0.5 text-[10px] text-white">
                {overdueCount} telat
              </span>
            ) : pendingCount > 0 ? (
              <span className="bg-gold-400 rounded px-1.5 py-0.5 text-[10px] text-[#131313]">
                {pendingCount} baru
              </span>
            ) : (
              loans.length
            )}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setTab("policy")}
          className={cn(
            "flex min-h-11 items-center justify-between gap-2 rounded-xl px-3.5 py-2 text-sm font-bold transition-colors",
            tab === "policy" ? "bg-navy-900 text-white" : "text-foreground hover:bg-surface-subtle",
          )}
        >
          <span className="inline-flex items-center gap-2">
            <Settings2 className="size-4" aria-hidden="true" />
            <span>Kebijakan Pinjam</span>
          </span>
          <span className="font-mono text-[11px] opacity-80">
            {policy.requireApproval ? "Approval ON" : "Otomatis"}
          </span>
        </button>
      </div>

      {/* =====================================================================
          TAB 1: KATALOG BARANG
         ===================================================================== */}
      {tab === "catalog" ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-foreground-muted text-sm">
              Kelola daftar perlengkapan E-BIO yang muncul di{" "}
              <code className="font-mono">/sop/inventaris</code>.
            </p>
            <Button type="button" variant="gold" onClick={openCreateForm}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Tambah Barang</span>
            </Button>
          </div>

          {showItemForm ? (
            <Card className="border-navy-200 shadow-[var(--shadow-lift)]">
              <CardHeader className="border-border border-b pb-4">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">
                    {editingItem
                      ? `Edit Barang: ${editingItem.name}`
                      : "Tambah Barang Katalog Baru"}
                  </CardTitle>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label="Tutup form"
                    onClick={() => setShowItemForm(false)}
                  >
                    <X className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-5">
                <form onSubmit={handleSaveItem} className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="adm-name"
                      className="text-foreground block text-xs font-semibold"
                    >
                      Nama Barang <span className="text-destructive">*</span>
                    </label>
                    <Input
                      id="adm-name"
                      required
                      placeholder="Contoh: Proyektor LCD Epson"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="adm-cat"
                      className="text-foreground block text-xs font-semibold"
                    >
                      Kategori <span className="text-destructive">*</span>
                    </label>
                    <Input
                      id="adm-cat"
                      required
                      placeholder="Contoh: Elektronik / Dokumentasi / Logistik"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="adm-stock"
                      className="text-foreground block text-xs font-semibold"
                    >
                      Stok Total <span className="text-destructive">*</span>
                    </label>
                    <Input
                      id="adm-stock"
                      type="number"
                      min={0}
                      max={999}
                      required
                      value={stockTotal}
                      onChange={(e) => setStockTotal(Math.max(0, Number(e.target.value) || 0))}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="adm-loc"
                      className="text-foreground block text-xs font-semibold"
                    >
                      Lokasi Rak / Box (Opsional)
                    </label>
                    <Input
                      id="adm-loc"
                      placeholder="Contoh: Box 1 · Lemari Sekre"
                      value={storageLocation}
                      onChange={(e) => setStorageLocation(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="adm-cond"
                      className="text-foreground block text-xs font-semibold"
                    >
                      Kondisi Barang
                    </label>
                    <select
                      id="adm-cond"
                      value={condition}
                      onChange={(e) => setCondition(e.target.value as ItemCondition)}
                      className="border-border-strong bg-surface text-foreground flex min-h-11 w-full rounded-[10px] border px-3 text-sm"
                    >
                      <option value="baik">Baik</option>
                      <option value="rusak_ringan">Rusak Ringan</option>
                      <option value="perbaikan">Dalam Perbaikan</option>
                      <option value="tidak_layak">Tidak Layak Pakai</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label
                      htmlFor="adm-photo"
                      className="text-foreground block text-xs font-semibold"
                    >
                      Foto Barang (Opsional)
                    </label>
                    <Input
                      id="adm-photo"
                      type="file"
                      accept={ACCEPTED_IMAGE_FILE_INPUT}
                      onChange={handleItemPhotoPick}
                    />
                    {editingItem?.photoUrl && !photoFile ? (
                      <label className="text-foreground-muted mt-1 inline-flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={removePhoto}
                          onChange={(e) => setRemovePhoto(e.target.checked)}
                        />
                        <span>Hapus foto saat ini</span>
                      </label>
                    ) : null}
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <label
                      htmlFor="adm-desc"
                      className="text-foreground block text-xs font-semibold"
                    >
                      Deskripsi Singkat / Kelengkapan (Opsional)
                    </label>
                    <Textarea
                      id="adm-desc"
                      placeholder="Contoh: Termasuk kabel HDMI, kabel power, dan tas bawaan."
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      className="min-h-20"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold">
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={(e) => setActive(e.target.checked)}
                        className="accent-navy-700 size-4"
                      />
                      <span>Tampilkan di katalog publik (Aktif)</span>
                    </label>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2 sm:col-span-2">
                    <Button type="button" variant="outline" onClick={() => setShowItemForm(false)}>
                      Batal
                    </Button>
                    <Button type="submit" variant="default" disabled={busyKey === "save-item"}>
                      {busyKey === "save-item" ? (
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Save className="size-4" aria-hidden="true" />
                      )}
                      <span>Simpan Barang</span>
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          {items.length === 0 ? (
            <Card>
              <CardContent className="text-foreground-muted p-8 text-center text-sm">
                Katalog barang masih kosong. Klik <strong>Tambah Barang</strong> untuk mulai
                mengisi.
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="border-border bg-surface flex flex-col gap-3 rounded-xl border p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="border-border bg-surface-subtle flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border">
                      {item.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.photoUrl}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Camera className="text-foreground-muted size-5" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-navy-900 font-heading text-sm font-bold">
                          {item.name}
                        </h3>
                        <StatusBadge status={item.active ? "aktif" : "nonaktif"} />
                        <span className="border-border bg-surface-subtle rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold">
                          Stok: {item.stockTotal}
                        </span>
                      </div>
                      <p className="text-foreground-muted text-xs">
                        {item.category} · Kondisi: {ITEM_CONDITION_LABELS[item.condition]}
                        {item.storageLocation ? ` · ${item.storageLocation}` : ""}
                      </p>
                      {item.description ? (
                        <p className="text-foreground-muted line-clamp-1 text-xs">
                          {item.description}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openEditForm(item)}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={busyKey === `toggle:${item.id}`}
                      onClick={() => handleToggleActive(item)}
                    >
                      <span>{item.active ? "Nonaktifkan" : "Aktifkan"}</span>
                    </Button>
                    {confirmDeleteId === item.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          disabled={busyKey === `delete:${item.id}`}
                          onClick={() => handleDeleteItem(item.id)}
                        >
                          Yakin Hapus
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDeleteId(null)}
                        >
                          Batal
                        </Button>
                      </div>
                    ) : (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setConfirmDeleteId(item.id)}
                        className="text-destructive hover:text-destructive"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        <span>Hapus</span>
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}

      {/* =====================================================================
          TAB 2: PEMINJAMAN & FOTO BUKTI PRIVAT
         ===================================================================== */}
      {tab === "loans" ? (
        <Card>
          <CardHeader className="border-border border-b">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">Daftar Peminjaman Inventaris</CardTitle>
                <CardDescription>
                  Foto bukti pengembalian dibuka melalui tautan aman sementara (berlaku 15 menit).
                </CardDescription>
              </div>
              <div className="relative w-full sm:max-w-xs">
                <Search
                  className="text-foreground-muted pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  placeholder="Cari kode, nama PJ, barang..."
                  value={loanQuery}
                  onChange={(e) => setLoanQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5 pt-2">
              {(
                [
                  { key: "all", label: "Semua" },
                  { key: "overdue", label: `Terlambat (${overdueCount})` },
                  { key: "pending_approval", label: `Menunggu (${pendingCount})` },
                  { key: "borrowed", label: "Dipinjam" },
                  { key: "returned", label: "Dikembalikan" },
                  { key: "cancelled", label: "Dibatalkan" },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setLoanFilter(f.key)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                    loanFilter === f.key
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
            {filteredLoans.length === 0 ? (
              <p className="text-foreground-muted py-6 text-center text-sm">
                Belum ada transaksi peminjaman yang cocok dengan filter ini.
              </p>
            ) : (
              <div className="space-y-3">
                {filteredLoans.map((loan) => (
                  <div
                    key={loan.id}
                    className="border-border bg-surface space-y-3 rounded-xl border p-4"
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="border-navy-200 bg-navy-50 text-navy-900 rounded border px-2 py-0.5 font-mono text-xs font-bold">
                            {loan.ticketCode}
                          </span>
                          <StatusBadge status={mapLoanStatus(loan.effectiveStatus)} />
                          {loan.department ? (
                            <span className="text-foreground-muted text-xs font-semibold">
                              {loan.department}
                            </span>
                          ) : null}
                        </div>
                        <h3 className="text-navy-900 text-sm font-bold">{loan.purpose}</h3>
                        <p className="text-foreground-muted text-xs">
                          Barang: {loan.items.map((i) => `${i.itemName} (${i.qty}x)`).join(", ")}
                        </p>
                        <p className="text-foreground-muted text-xs">
                          PJ:{" "}
                          <strong className="text-foreground">
                            {loan.borrowerName ?? "(dianonimkan)"}
                          </strong>
                          {loan.borrowerContact ? (
                            <>
                              {" · "}
                              <a
                                href={`https://wa.me/${loan.borrowerContact.replace(/\D/g, "")}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-navy-700 inline-flex items-center gap-0.5 font-mono font-semibold hover:underline"
                              >
                                {formatPhoneForDisplay(loan.borrowerContact)}
                                <ExternalLink className="size-3" aria-hidden="true" />
                              </a>
                            </>
                          ) : null}
                        </p>
                        {loan.returnConditionNote ? (
                          <p className="text-foreground text-xs">
                            <strong>Catatan kembali:</strong> {loan.returnConditionNote}
                          </p>
                        ) : null}
                      </div>

                      <div className="text-foreground-muted shrink-0 text-xs sm:text-right">
                        <p className="text-foreground font-semibold">
                          {formatHumanDateId(loan.borrowDate)} – {formatHumanDateId(loan.dueDate)}
                        </p>
                      </div>
                    </div>

                    <div className="border-border flex flex-wrap items-center gap-2 border-t pt-3">
                      {loan.hasReturnPhoto ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={busyKey === `proof:${loan.id}`}
                          onClick={() => handleViewProof(loan)}
                        >
                          <ImageIcon className="size-3.5" aria-hidden="true" />
                          <span>Lihat Foto Bukti</span>
                        </Button>
                      ) : null}

                      {loan.status === "pending_approval" ? (
                        <Button
                          type="button"
                          variant="gold"
                          size="sm"
                          disabled={busyKey === `loan:${loan.id}:approve`}
                          onClick={() => handleLoanAction(loan.id, "approve")}
                        >
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          <span>Setujui Pinjaman</span>
                        </Button>
                      ) : null}

                      {loan.status === "borrowed" ? (
                        <Button
                          type="button"
                          variant="default"
                          size="sm"
                          disabled={busyKey === `loan:${loan.id}:mark_returned`}
                          onClick={() => handleLoanAction(loan.id, "mark_returned")}
                        >
                          <PackageCheck className="size-3.5" aria-hidden="true" />
                          <span>Tandai Dikembalikan</span>
                        </Button>
                      ) : null}

                      {loan.status === "borrowed" || loan.status === "pending_approval" ? (
                        confirmCancelLoanId === loan.id ? (
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              disabled={busyKey === `loan:${loan.id}:cancel`}
                              onClick={() => handleLoanAction(loan.id, "cancel")}
                            >
                              Yakin Batalkan
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmCancelLoanId(null)}
                            >
                              Tutup
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="text-destructive hover:text-destructive"
                            onClick={() => setConfirmCancelLoanId(loan.id)}
                          >
                            <Ban className="size-3.5" aria-hidden="true" />
                            <span>Batalkan</span>
                          </Button>
                        )
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      ) : null}

      {/* =====================================================================
          TAB 3: KEBIJAKAN PEMINJAMAN
         ===================================================================== */}
      {tab === "policy" ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Kebijakan Peminjaman Inventaris</CardTitle>
            <CardDescription>
              Secara bawaan, peminjaman langsung aktif tanpa persetujuan dan PJ dapat membatalkan
              bila perlu.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!isSuperAdmin ? (
              <div className="border-gold-400 bg-gold-50 text-foreground flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed">
                <AlertCircle className="text-gold-800 mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>
                  Kamu masuk dengan peran <strong>Operator / CP</strong>. Hanya akun berstatus{" "}
                  <strong>Admin</strong> yang dapat mengubah kebijakan peminjaman inventaris.
                </p>
              </div>
            ) : null}
            <form onSubmit={handleSavePolicy} className="max-w-lg space-y-5">
              <label className="border-border bg-surface-subtle/50 flex cursor-pointer items-start gap-3 rounded-xl border p-4">
                <input
                  type="checkbox"
                  checked={policy.requireApproval}
                  disabled={!isSuperAdmin}
                  onChange={(e) => setPolicy((p) => ({ ...p, requireApproval: e.target.checked }))}
                  className="accent-navy-700 mt-0.5 size-4 shrink-0"
                />
                <span className="space-y-1 text-sm">
                  <span className="text-navy-900 block font-bold">
                    Peminjaman butuh persetujuan PJ Inventaris
                  </span>
                  <span className="text-foreground-muted block text-xs leading-relaxed">
                    Jika aktif, peminjaman baru berstatus Menunggu Persetujuan sampai admin menekan
                    tombol Setujui. Jika mati (default), langsung berstatus Dipinjam.
                  </span>
                </span>
              </label>

              <div className="space-y-1.5">
                <label
                  htmlFor="policy-max-days"
                  className="text-foreground block text-sm font-semibold"
                >
                  Batas Maksimal Durasi Pinjam (Hari)
                </label>
                <Input
                  id="policy-max-days"
                  type="number"
                  min={1}
                  max={60}
                  disabled={!isSuperAdmin}
                  value={policy.maxLoanDays}
                  onChange={(e) =>
                    setPolicy((p) => ({
                      ...p,
                      maxLoanDays: Math.min(60, Math.max(1, Number(e.target.value) || 1)),
                    }))
                  }
                />
              </div>

              {isSuperAdmin ? (
                <Button type="submit" variant="default" disabled={busyKey === "save-policy"}>
                  {busyKey === "save-policy" ? (
                    <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="size-4" aria-hidden="true" />
                  )}
                  <span>Simpan Kebijakan</span>
                </Button>
              ) : null}
            </form>
          </CardContent>
        </Card>
      ) : null}

      {/* Native <dialog> Lightbox for Private Signed Proof Photo */}
      <dialog
        ref={proofDialogRef}
        aria-label="Foto Bukti Pengembalian"
        className="m-auto max-w-xl rounded-2xl border p-0 backdrop:bg-black/60"
        onClose={() => setProofModal(null)}
        onClick={(e) => {
          if (e.target === proofDialogRef.current) proofDialogRef.current?.close();
        }}
      >
        {proofModal ? (
          <div className="bg-surface p-4 sm:p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="font-heading text-navy-900 text-sm font-bold">
                Foto Bukti Pengembalian · <span className="font-mono">{proofModal.code}</span>
              </p>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Tutup foto bukti"
                onClick={() => proofDialogRef.current?.close()}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={proofModal.url}
              alt={`Bukti pengembalian ${proofModal.code}`}
              className="max-h-[70vh] w-full rounded-xl object-contain"
            />
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
