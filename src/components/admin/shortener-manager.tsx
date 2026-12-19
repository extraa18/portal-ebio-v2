"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  ExternalLink,
  Link2,
  Loader2,
  Pencil,
  Plus,
  Power,
  QrCode,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { CopyUrlButton } from "@/components/shortener/copy-url-button";
import { QrCodePanel } from "@/components/shortener/qr-code-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/state-feedback";
import { StatusBadge } from "@/components/ui/status-badge";
import { fetchJsonWithFeedback } from "@/lib/client-fetch";
import { useScrollToFeedback } from "@/lib/use-feedback-scroll";

export interface AdminShortlinkItem {
  id: number;
  slug: string;
  targetUrl: string;
  title: string | null;
  clickCount: number;
  expiresAt: string | null;
  active: boolean;
  createdAt: string;
}

type StatusFilter = "all" | "active" | "inactive" | "expired";

function getLinkState(item: AdminShortlinkItem): "active" | "inactive" | "expired" {
  if (!item.active) return "inactive";
  if (item.expiresAt && new Date(item.expiresAt).getTime() <= Date.now()) return "expired";
  return "active";
}

function formatDateId(iso: string | null): string {
  if (!iso) return "Permanen";
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(iso));
}

function toDateInputValue(iso: string | null): string {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}

interface ShortenerManagerProps {
  initialLinks: AdminShortlinkItem[];
  origin: string;
}

export function ShortenerManager({ initialLinks, origin }: ShortenerManagerProps) {
  const router = useRouter();
  const [items, setItems] = useState<AdminShortlinkItem[]>(initialLinks);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [bannerSeq, setBannerSeq] = useState(0);
  const bannerRef = useScrollToFeedback<HTMLDivElement>(bannerSeq, { block: "center" });
  const [busyId, setBusyId] = useState<number | null>(null);

  function showBanner(next: { type: "success" | "error"; text: string }) {
    setBanner(next);
    setBannerSeq((n) => n + 1);
  }

  // Modal targets + native <dialog> refs
  const createDialogRef = useRef<HTMLDialogElement>(null);
  const editDialogRef = useRef<HTMLDialogElement>(null);
  const qrDialogRef = useRef<HTMLDialogElement>(null);
  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  const [qrItem, setQrItem] = useState<AdminShortlinkItem | null>(null);
  const [deleteItem, setDeleteItem] = useState<AdminShortlinkItem | null>(null);
  const [editItem, setEditItem] = useState<AdminShortlinkItem | null>(null);

  // Create form state
  const [createUrl, setCreateUrl] = useState("");
  const [createSlug, setCreateSlug] = useState("");
  const [createTitle, setCreateTitle] = useState("");
  const [createExpiry, setCreateExpiry] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  // Edit form state
  const [editUrl, setEditUrl] = useState("");
  const [editTitle, setEditTitle] = useState("");
  const [editExpiry, setEditExpiry] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleting, setDeleting] = useState(false);

  const stats = useMemo(() => {
    let activeCount = 0;
    let inactiveCount = 0;
    let expiredCount = 0;
    let totalClicks = 0;

    for (const item of items) {
      totalClicks += item.clickCount;
      const st = getLinkState(item);
      if (st === "active") activeCount++;
      else if (st === "inactive") inactiveCount++;
      else expiredCount++;
    }

    return {
      total: items.length,
      active: activeCount,
      inactive: inactiveCount,
      expired: expiredCount,
      totalClicks,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((item) => {
      const state = getLinkState(item);
      if (filter !== "all" && state !== filter) return false;
      if (!q) return true;
      return (
        item.slug.toLowerCase().includes(q) ||
        item.targetUrl.toLowerCase().includes(q) ||
        (item.title?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [items, search, filter]);

  function shortUrlFor(slug: string) {
    return `${origin.replace(/\/$/, "")}/${slug}`;
  }

  function openCreateModal() {
    setCreateError(null);
    createDialogRef.current?.showModal();
  }

  function openEditModal(item: AdminShortlinkItem) {
    setEditItem(item);
    setEditUrl(item.targetUrl);
    setEditTitle(item.title ?? "");
    setEditExpiry(toDateInputValue(item.expiresAt));
    setEditError(null);
    editDialogRef.current?.showModal();
  }

  function openQrModal(item: AdminShortlinkItem) {
    setQrItem(item);
    qrDialogRef.current?.showModal();
  }

  function openDeleteModal(item: AdminShortlinkItem) {
    setDeleteItem(item);
    deleteDialogRef.current?.showModal();
  }

  async function handleCreateSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCreateError(null);
    setCreating(true);

    try {
      const res = await fetch("/api/admin/shortener", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUrl: createUrl.trim(),
          customSlug: createSlug.trim() || undefined,
          title: createTitle.trim() || undefined,
          expiresAt: createExpiry || null,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        link?: AdminShortlinkItem;
      };

      if (!res.ok || !data.ok || !data.link) {
        setCreateError(data.message ?? "Gagal membuat tautan pendek.");
        return;
      }

      setItems((prev) => [data.link!, ...prev]);
      setCreateUrl("");
      setCreateSlug("");
      setCreateTitle("");
      setCreateExpiry("");
      createDialogRef.current?.close();
      showBanner({ type: "success", text: `Tautan /${data.link.slug} berhasil dibuat.` });
      router.refresh();
    } catch {
      setCreateError("Koneksi terputus saat menyimpan tautan.");
    } finally {
      setCreating(false);
    }
  }

  async function handleEditSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editItem) return;
    setEditError(null);
    setSavingEdit(true);

    try {
      const res = await fetch(`/api/admin/shortener/${editItem.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetUrl: editUrl.trim(),
          title: editTitle.trim() || null,
          expiresAt: editExpiry || null,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        link?: AdminShortlinkItem;
      };

      if (!res.ok || !data.ok || !data.link) {
        setEditError(data.message ?? "Gagal memperbarui tautan.");
        return;
      }

      setItems((prev) => prev.map((row) => (row.id === data.link!.id ? data.link! : row)));
      editDialogRef.current?.close();
      showBanner({ type: "success", text: `Perubahan pada /${data.link.slug} tersimpan.` });
      router.refresh();
    } catch {
      setEditError("Koneksi terputus saat menyimpan perubahan.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleToggleActive(item: AdminShortlinkItem) {
    if (busyId !== null) return;
    setBusyId(item.id);
    setBanner(null);

    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        link?: AdminShortlinkItem;
      }>(
        `/api/admin/shortener/${item.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ active: !item.active }),
        },
        {
          fallbackErrorMessage: "Gagal mengubah status tautan.",
          networkErrorMessage: "Koneksi gagal saat mengubah status tautan.",
        },
      );

      if (!res.ok || !res.data.link) {
        showBanner({
          type: "error",
          text: !res.ok ? res.message : "Gagal mengubah status tautan.",
        });
        return;
      }

      const updated = res.data.link;
      setItems((prev) => prev.map((row) => (row.id === updated.id ? updated : row)));
      showBanner({
        type: "success",
        text: updated.active
          ? `Tautan /${updated.slug} diaktifkan kembali.`
          : `Tautan /${updated.slug} dinonaktifkan.`,
      });
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteItem || deleting) return;
    setDeleting(true);

    try {
      const res = await fetchJsonWithFeedback<{ ok?: boolean; message?: string }>(
        `/api/admin/shortener/${deleteItem.id}`,
        { method: "DELETE" },
        {
          fallbackErrorMessage: "Gagal menghapus tautan.",
          networkErrorMessage: "Koneksi terputus saat menghapus tautan.",
        },
      );

      if (!res.ok) {
        showBanner({ type: "error", text: res.message });
        deleteDialogRef.current?.close();
        return;
      }

      const deletedSlug = deleteItem.slug;
      setItems((prev) => prev.filter((row) => row.id !== deleteItem.id));
      deleteDialogRef.current?.close();
      setDeleteItem(null);
      showBanner({ type: "success", text: `Tautan /${deletedSlug} telah dihapus.` });
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="border-border bg-surface rounded-2xl border p-4 shadow-[var(--shadow-card)]">
          <p className="text-foreground-muted font-mono text-[11px] font-semibold uppercase">
            Total Tautan
          </p>
          <p className="font-heading text-navy-900 mt-1 text-2xl font-extrabold">{stats.total}</p>
        </div>
        <div className="border-border bg-surface rounded-2xl border p-4 shadow-[var(--shadow-card)]">
          <p className="text-foreground-muted font-mono text-[11px] font-semibold uppercase">
            Aktif
          </p>
          <p className="font-heading mt-1 text-2xl font-extrabold text-[var(--status-success-fg)]">
            {stats.active}
          </p>
        </div>
        <div className="border-border bg-surface rounded-2xl border p-4 shadow-[var(--shadow-card)]">
          <p className="text-foreground-muted font-mono text-[11px] font-semibold uppercase">
            Nonaktif / Habis
          </p>
          <p className="font-heading text-foreground-muted mt-1 text-2xl font-extrabold">
            {stats.inactive + stats.expired}
          </p>
        </div>
        <div className="border-border bg-navy-900 rounded-2xl border p-4 text-white shadow-[var(--shadow-card)]">
          <p className="text-gold-400 font-mono text-[11px] font-semibold uppercase">Total Klik</p>
          <p className="font-heading mt-1 text-2xl font-extrabold">
            {stats.totalClicks.toLocaleString("id-ID")}
          </p>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner ? (
        <div
          ref={bannerRef}
          tabIndex={-1}
          role={banner.type === "error" ? "alert" : "status"}
          aria-live={banner.type === "error" ? "assertive" : "polite"}
          className={
            banner.type === "error"
              ? "flex scroll-mt-36 scroll-mb-12 items-center justify-between gap-3 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-4 py-3 text-sm font-medium text-[var(--status-danger-fg)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--status-danger-fg)]"
              : "flex scroll-mt-36 scroll-mb-12 items-center justify-between gap-3 rounded-xl border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-4 py-3 text-sm font-medium text-[var(--status-success-fg)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--status-success-fg)]"
          }
        >
          <span>{banner.text}</span>
          <button
            type="button"
            aria-label="Tutup pemberitahuan"
            onClick={() => setBanner(null)}
            className="cursor-pointer rounded p-1 hover:bg-black/5"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {/* Toolbar: Search + Filter + Create Button */}
      <div className="border-border bg-surface flex flex-col gap-3 rounded-2xl border p-4 shadow-[var(--shadow-card)] lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="text-foreground-muted pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2"
              aria-hidden="true"
            />
            <Input
              id="admin-shortener-search"
              name="search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari alias, URL tujuan, atau label..."
              aria-label="Cari tautan pendek"
              className="pl-10"
            />
          </div>

          <div
            role="group"
            aria-label="Filter status tautan"
            className="flex flex-wrap items-center gap-1.5"
          >
            {(
              [
                { key: "all", label: "Semua" },
                { key: "active", label: "Aktif" },
                { key: "inactive", label: "Nonaktif" },
                { key: "expired", label: "Kedaluwarsa" },
              ] as const
            ).map((opt) => (
              <Button
                key={opt.key}
                type="button"
                size="sm"
                variant={filter === opt.key ? "default" : "outline"}
                aria-pressed={filter === opt.key}
                onClick={() => setFilter(opt.key)}
              >
                {opt.label}
              </Button>
            ))}
          </div>
        </div>

        <Button type="button" variant="gold" size="default" onClick={openCreateModal}>
          <Plus className="size-4" aria-hidden="true" />
          <span>Buat Tautan</span>
        </Button>
      </div>

      {/* Empty State or Responsive List / Table */}
      {filteredItems.length === 0 ? (
        <EmptyState
          title={
            items.length === 0
              ? "Belum ada tautan pendek tersimpan"
              : "Tidak ada tautan yang cocok dengan pencarian"
          }
          description={
            items.length === 0
              ? "Buat tautan pendek pertama untuk mulai memantau klik dan menghasilkan QR Code siap cetak."
              : "Coba ubah kata kunci pencarian atau pilih filter status Semua."
          }
          action={
            items.length === 0 ? (
              <Button type="button" onClick={openCreateModal}>
                <Plus className="size-4" aria-hidden="true" />
                <span>Buat Tautan Pertama</span>
              </Button>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setSearch("");
                  setFilter("all");
                }}
              >
                Reset Filter
              </Button>
            )
          }
        />
      ) : (
        <>
          {/* Mobile 360px Stacked Card List (< md) */}
          <div className="space-y-3 md:hidden">
            {filteredItems.map((item) => {
              const st = getLinkState(item);
              const fullUrl = shortUrlFor(item.slug);
              return (
                <article
                  key={item.id}
                  className="border-border bg-surface space-y-3 rounded-2xl border p-4 shadow-[var(--shadow-card)]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <a
                        href={fullUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-navy-900 inline-flex max-w-full items-center gap-1 font-mono text-sm font-bold underline-offset-4 hover:underline"
                      >
                        <span className="truncate">/{item.slug}</span>
                        <ExternalLink
                          className="text-navy-700 size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                      </a>
                      {item.title ? (
                        <p className="text-foreground truncate text-xs font-medium">{item.title}</p>
                      ) : null}
                    </div>
                    <StatusBadge
                      status={
                        st === "active" ? "aktif" : st === "expired" ? "kedaluwarsa" : "nonaktif"
                      }
                    />
                  </div>

                  <p className="text-foreground-muted truncate text-xs">{item.targetUrl}</p>

                  <div className="text-foreground-muted flex items-center justify-between text-xs">
                    <span>
                      <strong className="text-foreground font-mono">{item.clickCount}</strong> klik
                    </span>
                    <span>Batas: {formatDateId(item.expiresAt)}</span>
                  </div>

                  <div className="border-border flex flex-wrap items-center gap-1.5 border-t pt-3">
                    <CopyUrlButton value={fullUrl} label="Salin" variant="secondary" size="sm" />
                    <Button asChild size="sm" variant="outline">
                      <Link href={`/admin/shortener/${item.id}`}>
                        <BarChart3 className="size-3.5" aria-hidden="true" />
                        <span>Statistik</span>
                      </Link>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openQrModal(item)}
                    >
                      <QrCode className="size-3.5" aria-hidden="true" />
                      <span>QR</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => openEditModal(item)}
                    >
                      <Pencil className="size-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busyId === item.id}
                      onClick={() => handleToggleActive(item)}
                    >
                      <Power className="size-3.5" aria-hidden="true" />
                      <span>{item.active ? "Nonaktifkan" : "Aktifkan"}</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-destructive hover:text-destructive hover:bg-[var(--status-danger-bg)]"
                      onClick={() => openDeleteModal(item)}
                    >
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      <span>Hapus</span>
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Desktop Semantic Table (md+) */}
          <div
            tabIndex={0}
            role="region"
            aria-label="Daftar tautan pendek E-BIO"
            className="border-border bg-surface hidden overflow-x-auto rounded-2xl border shadow-[var(--shadow-card)] md:block"
          >
            <table className="w-full border-collapse text-left text-sm">
              <caption className="sr-only">Daftar seluruh tautan pendek yang tersimpan</caption>
              <thead className="border-border bg-surface-subtle/80 text-foreground-muted border-b text-xs font-semibold uppercase">
                <tr>
                  <th scope="col" className="px-4 py-3.5">
                    Alias &amp; Tujuan
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Status
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-right">
                    Klik
                  </th>
                  <th scope="col" className="px-4 py-3.5">
                    Kedaluwarsa
                  </th>
                  <th scope="col" className="px-4 py-3.5 text-right">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {filteredItems.map((item) => {
                  const st = getLinkState(item);
                  const fullUrl = shortUrlFor(item.slug);
                  return (
                    <tr key={item.id} className="hover:bg-surface-subtle/40 transition-colors">
                      <th scope="row" className="max-w-sm px-4 py-3.5 font-normal">
                        <div className="flex items-center gap-2">
                          <a
                            href={fullUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-navy-900 hover:text-navy-700 inline-flex items-center gap-1 font-mono font-semibold underline-offset-4 hover:underline"
                          >
                            <span>/{item.slug}</span>
                            <ExternalLink className="text-navy-700 size-3" aria-hidden="true" />
                          </a>
                          <CopyUrlButton
                            value={fullUrl}
                            size="icon"
                            variant="ghost"
                            ariaLabel={`Salin tautan /${item.slug}`}
                            className="size-7"
                          />
                        </div>
                        {item.title ? (
                          <p className="text-foreground mt-0.5 truncate text-xs font-medium">
                            {item.title}
                          </p>
                        ) : null}
                        <p className="text-foreground-muted mt-0.5 truncate text-xs">
                          {item.targetUrl}
                        </p>
                      </th>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        <StatusBadge
                          status={
                            st === "active"
                              ? "aktif"
                              : st === "expired"
                                ? "kedaluwarsa"
                                : "nonaktif"
                          }
                        />
                      </td>
                      <td className="text-navy-900 px-4 py-3.5 text-right font-mono font-semibold">
                        {item.clickCount.toLocaleString("id-ID")}
                      </td>
                      <td className="text-foreground-muted px-4 py-3.5 text-xs whitespace-nowrap">
                        {formatDateId(item.expiresAt)}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <Button asChild size="sm" variant="outline">
                            <Link href={`/admin/shortener/${item.id}`}>
                              <BarChart3 className="size-3.5" aria-hidden="true" />
                              <span>Statistik</span>
                            </Link>
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Unduh QR /${item.slug}`}
                            onClick={() => openQrModal(item)}
                          >
                            <QrCode className="size-4" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Edit /${item.slug}`}
                            onClick={() => openEditModal(item)}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            disabled={busyId === item.id}
                            aria-label={
                              item.active ? `Nonaktifkan /${item.slug}` : `Aktifkan /${item.slug}`
                            }
                            onClick={() => handleToggleActive(item)}
                          >
                            <Power
                              className={`size-4 ${item.active ? "text-navy-700" : "text-foreground-muted"}`}
                              aria-hidden="true"
                            />
                          </Button>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Hapus /${item.slug}`}
                            className="text-destructive hover:text-destructive hover:bg-[var(--status-danger-bg)]"
                            onClick={() => openDeleteModal(item)}
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* =====================================================================
          Native <dialog>: Create Shortlink Modal
         ===================================================================== */}
      <dialog
        ref={createDialogRef}
        aria-labelledby="create-link-title"
        className="ebio-modal-dialog"
      >
        <div className="border-border flex items-center justify-between border-b px-5 py-4">
          <div className="flex items-center gap-2">
            <Link2 className="text-navy-700 size-4" aria-hidden="true" />
            <h2 id="create-link-title" className="font-heading text-navy-900 text-lg font-bold">
              Buat Tautan Pendek (Admin)
            </h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Tutup dialog"
            onClick={() => createDialogRef.current?.close()}
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <form onSubmit={handleCreateSubmit} className="space-y-4 p-5">
          <div className="space-y-1.5">
            <Label htmlFor="admin-create-url" required>
              URL Tujuan
            </Label>
            <Input
              id="admin-create-url"
              type="url"
              required
              autoFocus
              value={createUrl}
              onChange={(e) => setCreateUrl(e.target.value)}
              placeholder="https://..."
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="admin-create-slug">Alias Kustom (Opsional)</Label>
            <Input
              id="admin-create-slug"
              value={createSlug}
              onChange={(e) => setCreateSlug(e.target.value.toLowerCase().replace(/\s+/g, "-"))}
              placeholder="misal: oprec-2026"
              className="font-mono"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="admin-create-title">Label (Opsional)</Label>
              <Input
                id="admin-create-title"
                value={createTitle}
                onChange={(e) => setCreateTitle(e.target.value)}
                placeholder="Form Pendaftaran"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-create-expiry">Kedaluwarsa (Opsional)</Label>
              <Input
                id="admin-create-expiry"
                type="date"
                value={createExpiry}
                onChange={(e) => setCreateExpiry(e.target.value)}
              />
            </div>
          </div>

          {createError ? (
            <p
              role="alert"
              className="rounded-[10px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--status-danger-fg)]"
            >
              {createError}
            </p>
          ) : null}

          <div className="border-border flex justify-end gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={() => createDialogRef.current?.close()}
            >
              Batal
            </Button>
            <Button type="submit" disabled={creating}>
              {creating ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              <span>Simpan Tautan</span>
            </Button>
          </div>
        </form>
      </dialog>

      {/* =====================================================================
          Native <dialog>: Edit Shortlink Modal
         ===================================================================== */}
      <dialog ref={editDialogRef} aria-labelledby="edit-link-title" className="ebio-modal-dialog">
        <div className="border-border flex items-center justify-between border-b px-5 py-4">
          <h2 id="edit-link-title" className="font-heading text-navy-900 text-lg font-bold">
            Edit Tautan <span className="text-navy-700 font-mono">/{editItem?.slug}</span>
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Tutup dialog edit"
            onClick={() => editDialogRef.current?.close()}
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <form onSubmit={handleEditSubmit} className="space-y-4 p-5">
          <div className="space-y-1.5">
            <Label htmlFor="admin-edit-url" required>
              URL Tujuan Baru
            </Label>
            <Input
              id="admin-edit-url"
              type="url"
              required
              autoFocus
              value={editUrl}
              onChange={(e) => setEditUrl(e.target.value)}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="admin-edit-title">Label</Label>
              <Input
                id="admin-edit-title"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                placeholder="Opsional"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="admin-edit-expiry">Tanggal Kedaluwarsa</Label>
              <Input
                id="admin-edit-expiry"
                type="date"
                value={editExpiry}
                onChange={(e) => setEditExpiry(e.target.value)}
              />
              <p className="text-foreground-muted text-[11px]">Kosongkan untuk permanen.</p>
            </div>
          </div>

          {editError ? (
            <p
              role="alert"
              className="rounded-[10px] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-xs font-medium text-[var(--status-danger-fg)]"
            >
              {editError}
            </p>
          ) : null}

          <div className="border-border flex justify-end gap-2 border-t pt-4">
            <Button type="button" variant="outline" onClick={() => editDialogRef.current?.close()}>
              Batal
            </Button>
            <Button type="submit" disabled={savingEdit}>
              {savingEdit ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              <span>Simpan Perubahan</span>
            </Button>
          </div>
        </form>
      </dialog>

      {/* =====================================================================
          Native <dialog>: QR Code Modal
         ===================================================================== */}
      <dialog ref={qrDialogRef} aria-labelledby="qr-modal-title" className="ebio-modal-dialog">
        <div className="border-border flex items-center justify-between border-b px-5 py-4">
          <h2 id="qr-modal-title" className="font-heading text-navy-900 text-lg font-bold">
            QR Code <span className="text-navy-700 font-mono">/{qrItem?.slug}</span>
          </h2>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Tutup dialog QR"
            onClick={() => qrDialogRef.current?.close()}
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        <div className="space-y-4 p-5">
          {qrItem ? (
            <>
              <QrCodePanel url={shortUrlFor(qrItem.slug)} slug={qrItem.slug} />
              <div className="border-border bg-surface-subtle/70 flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5">
                <span className="text-navy-900 truncate font-mono text-xs font-semibold">
                  {shortUrlFor(qrItem.slug).replace(/^https?:\/\//, "")}
                </span>
                <CopyUrlButton value={shortUrlFor(qrItem.slug)} size="sm" variant="secondary" />
              </div>
            </>
          ) : null}
        </div>
      </dialog>

      {/* =====================================================================
          Native <dialog>: Destructive Delete Confirmation (autofocus on Cancel!)
         ===================================================================== */}
      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-link-title"
        className="ebio-modal-dialog"
      >
        <div className="space-y-4 p-5">
          <h2 id="delete-link-title" className="font-heading text-navy-900 text-lg font-bold">
            Hapus tautan <span className="text-destructive font-mono">/{deleteItem?.slug}</span>?
          </h2>
          <p className="text-foreground-muted text-sm leading-relaxed">
            Tindakan ini menghapus tautan pendek beserta seluruh statistik kliknya secara permanen.
            Jika poster cetak masih menggunakan alamat ini, pertimbangkan untuk{" "}
            <strong className="text-foreground">menonaktifkan</strong> saja alih-alih menghapus.
          </p>

          <div className="border-border flex justify-end gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              autoFocus
              onClick={() => deleteDialogRef.current?.close()}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleting}
              onClick={handleConfirmDelete}
            >
              {deleting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
              <span>Ya, Hapus Permanen</span>
            </Button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
