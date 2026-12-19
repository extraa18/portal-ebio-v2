"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Database,
  ExternalLink,
  ListChecks,
  LoaderCircle,
  Phone,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
  UserPlus,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { fetchJsonWithFeedback } from "@/lib/client-fetch";
import { useScrollToFeedback } from "@/lib/use-feedback-scroll";
import { cn } from "@/lib/utils";
import type { RetentionLastReport, RetentionRunSummary } from "@/modules/admin/retention";
import type { AdminAccountView, EditablePortalSettings } from "@/modules/admin/service";
import type { FormOptionItem } from "@/modules/forms/types";
import type { AdminRole, ServiceType } from "@/types";

interface SettingsManagerProps {
  initialSettings: EditablePortalSettings;
  initialAdmins: AdminAccountView[];
  initialLastRetentionReport?: RetentionLastReport | null;
  retentionDryRunEnvLocked?: boolean;
  currentAdminId: number;
  isSuperAdmin: boolean;
}

type SettingsTab = "options" | "contacts" | "admins" | "retention";

const SERVICE_META: ReadonlyArray<{ key: ServiceType; label: string }> = [
  { key: "surat", label: "Permintaan Surat (SRT)" },
  { key: "desain", label: "Request Desain (DSN)" },
  { key: "konsul", label: "Konsul Desain (KSL)" },
  { key: "inventaris", label: "Inventaris E-BIO (INV)" },
];

type OptionListKey = "departments" | "letter_types" | "design_types" | "publication_channels";

const OPTION_GROUPS: ReadonlyArray<{
  key: OptionListKey;
  title: string;
  placeholder: string;
}> = [
  { key: "departments", title: "Daftar Departemen", placeholder: "Contoh: KADERISASI" },
  { key: "letter_types", title: "Jenis Surat (Sekretaris)", placeholder: "Contoh: Surat Tugas" },
  { key: "design_types", title: "Jenis Desain (MEDFO)", placeholder: "Contoh: Umbul-umbul" },
  {
    key: "publication_channels",
    title: "Platform Publikasi (MEDFO)",
    placeholder: "Contoh: TikTok E-BIO",
  },
];

export function SettingsManager({
  initialSettings,
  initialAdmins,
  initialLastRetentionReport = null,
  retentionDryRunEnvLocked = false,
  currentAdminId,
  isSuperAdmin,
}: SettingsManagerProps) {
  const router = useRouter();
  const [tab, setTab] = useState<SettingsTab>("options");
  const [settings, setSettings] = useState<EditablePortalSettings>(initialSettings);
  const [admins, setAdmins] = useState<AdminAccountView[]>(initialAdmins);

  const [newOptionText, setNewOptionText] = useState<Record<OptionListKey, string>>({
    departments: "",
    letter_types: "",
    design_types: "",
    publication_channels: "",
  });
  const [newSlug, setNewSlug] = useState("");
  const [newBlockedDomain, setNewBlockedDomain] = useState("");

  // Admin whitelist form
  const [newAdminEmail, setNewAdminEmail] = useState("");
  const [newAdminName, setNewAdminName] = useState("");
  const [newAdminRole, setNewAdminRole] = useState<AdminRole>("operator");
  const [newAdminTelegramId, setNewAdminTelegramId] = useState("");
  const [telegramIdDrafts, setTelegramIdDrafts] = useState<Record<number, string>>(() =>
    Object.fromEntries(
      initialAdmins.map((a) => [a.id, a.telegramUserId ? String(a.telegramUserId) : ""]),
    ),
  );
  const [confirmDeleteAdminId, setConfirmDeleteAdminId] = useState<number | null>(null);
  const [retentionPreview, setRetentionPreview] = useState<RetentionRunSummary | null>(null);
  const [lastRetentionReport, setLastRetentionReport] = useState<RetentionLastReport | null>(
    initialLastRetentionReport,
  );
  const effectiveDryRunOnly = settings.retention_policy.dryRunOnly || retentionDryRunEnvLocked;

  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [feedbackSeq, setFeedbackSeq] = useState(0);
  const feedbackRef = useScrollToFeedback<HTMLDivElement>(feedbackSeq, { block: "center" });

  function showFeedback(next: { kind: "ok" | "error"; text: string }) {
    setFeedback(next);
    setFeedbackSeq((n) => n + 1);
  }

  function addOptionItem(group: OptionListKey) {
    const label = newOptionText[group].trim();
    if (!label) return;
    if (settings[group].some((item) => item.value.toLowerCase() === label.toLowerCase())) {
      showFeedback({ kind: "error", text: `"${label}" sudah ada dalam daftar.` });
      return;
    }
    setSettings((prev) => ({
      ...prev,
      [group]: [...prev[group], { value: label, label, active: true }],
    }));
    setNewOptionText((prev) => ({ ...prev, [group]: "" }));
    setFeedback(null);
  }

  function toggleOptionActive(group: OptionListKey, index: number) {
    setSettings((prev) => ({
      ...prev,
      [group]: prev[group].map((item, idx) =>
        idx === index ? { ...item, active: item.active === false } : item,
      ),
    }));
  }

  function removeOptionItem(group: OptionListKey, index: number) {
    if (settings[group].length <= 1) {
      showFeedback({ kind: "error", text: "Minimal harus tersisa 1 pilihan dalam daftar ini." });
      return;
    }
    setSettings((prev) => ({
      ...prev,
      [group]: prev[group].filter((_, idx) => idx !== index),
    }));
  }

  async function handleSaveSettings() {
    if (busyKey) return;
    setBusyKey("save-settings");
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        settings?: EditablePortalSettings;
      }>(
        "/api/admin/settings",
        {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(settings),
        },
        {
          fallbackErrorMessage: "Gagal menyimpan pengaturan.",
          networkErrorMessage: "Koneksi gagal saat menyimpan pengaturan.",
        },
      );
      if (!res.ok) {
        showFeedback({
          kind: "error",
          text: res.message,
        });
        return;
      }
      if (res.data.settings) setSettings(res.data.settings);
      showFeedback({
        kind: "ok",
        text: res.data.message ?? "Pengaturan portal tersimpan.",
      });
      router.refresh();
    } finally {
      setBusyKey(null);
    }
  }

  async function handleAddAdmin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busyKey) return;
    setBusyKey("add-admin");
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        admin?: AdminAccountView;
      }>(
        "/api/admin/admins",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: newAdminEmail.trim(),
            name: newAdminName.trim(),
            role: newAdminRole,
            ...(newAdminTelegramId.trim() ? { telegramUserId: newAdminTelegramId.trim() } : {}),
          }),
        },
        {
          fallbackErrorMessage: "Gagal menambahkan pengurus.",
          networkErrorMessage: "Koneksi gagal saat menambahkan pengurus.",
        },
      );
      if (!res.ok || !res.data.admin) {
        showFeedback({
          kind: "error",
          text: !res.ok ? res.message : "Gagal menambahkan pengurus.",
        });
        return;
      }
      setAdmins((prev) => [...prev, res.data.admin!]);
      setTelegramIdDrafts((prev) => ({
        ...prev,
        [res.data.admin!.id]: res.data.admin!.telegramUserId
          ? String(res.data.admin!.telegramUserId)
          : "",
      }));
      setNewAdminEmail("");
      setNewAdminName("");
      setNewAdminRole("operator");
      setNewAdminTelegramId("");
      showFeedback({ kind: "ok", text: res.data.message ?? "Pengurus ditambahkan." });
    } finally {
      setBusyKey(null);
    }
  }

  async function handlePatchAdmin(
    targetId: number,
    patch: { role?: AdminRole; active?: boolean; telegramUserId?: string | number | null },
  ) {
    if (busyKey) return;
    setBusyKey(`admin:${targetId}`);
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        admin?: AdminAccountView;
      }>(
        `/api/admin/admins/${targetId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(patch),
        },
        {
          fallbackErrorMessage: "Gagal memperbarui akun pengurus.",
          networkErrorMessage: "Koneksi gagal saat memperbarui akun pengurus.",
        },
      );
      if (!res.ok || !res.data.admin) {
        showFeedback({
          kind: "error",
          text: !res.ok ? res.message : "Gagal memperbarui akun pengurus.",
        });
        return;
      }
      setAdmins((prev) => prev.map((a) => (a.id === targetId ? res.data.admin! : a)));
      setTelegramIdDrafts((prev) => ({
        ...prev,
        [targetId]: res.data.admin!.telegramUserId ? String(res.data.admin!.telegramUserId) : "",
      }));
      showFeedback({ kind: "ok", text: res.data.message ?? "Akun diperbarui." });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleDeleteAdmin(targetId: number) {
    if (busyKey) return;
    setBusyKey(`del-admin:${targetId}`);
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{ ok?: boolean; message?: string }>(
        `/api/admin/admins/${targetId}`,
        { method: "DELETE" },
        {
          fallbackErrorMessage: "Gagal menghapus pengurus.",
          networkErrorMessage: "Koneksi gagal saat menghapus pengurus.",
        },
      );
      if (!res.ok) {
        showFeedback({ kind: "error", text: res.message });
        return;
      }
      setAdmins((prev) => prev.filter((a) => a.id !== targetId));
      setConfirmDeleteAdminId(null);
      showFeedback({ kind: "ok", text: res.data.message ?? "Pengurus dihapus dari whitelist." });
    } finally {
      setBusyKey(null);
    }
  }

  async function handlePreviewRetentionDryRun() {
    if (busyKey) return;
    setBusyKey("dry-run-retention");
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        summary?: RetentionRunSummary;
      }>(
        "/api/admin/retention/run",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dryRun: true }),
        },
        {
          fallbackErrorMessage: "Gagal menjalankan simulasi retensi.",
          networkErrorMessage: "Koneksi gagal saat menjalankan simulasi retensi.",
        },
      );
      if (!res.ok || !res.data.summary) {
        showFeedback({
          kind: "error",
          text: !res.ok ? res.message : "Gagal menjalankan simulasi retensi.",
        });
        return;
      }
      const summary = res.data.summary;
      setRetentionPreview(summary);
      setLastRetentionReport({
        ranAt: new Date().toISOString(),
        source: "admin",
        dryRun: summary.dryRun,
        dryRunOnlyEnforced: summary.dryRunOnlyEnforced,
        anonymizedTickets: summary.anonymizedTickets,
        anonymizedTelegramNotifications: summary.anonymizedTelegramNotifications,
        purgedTelegramNotifications: summary.purgedTelegramNotifications,
        deletedReturnPhotos: summary.deletedReturnPhotos,
        reconciledOrphanPhotos: summary.reconciledOrphanPhotos,
        orphanStorageObjectsSample: summary.orphanStorageObjects.slice(0, 20),
        rolledUpClicks: summary.rolledUpClicks,
        purgedTickets: summary.purgedTickets,
        purgedRateLimits: summary.purgedRateLimits,
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function handleRunRetentionNow() {
    if (busyKey) return;
    setBusyKey("run-retention");
    setFeedback(null);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        summary?: RetentionRunSummary;
      }>(
        "/api/admin/retention/run",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dryRun: false }),
        },
        {
          fallbackErrorMessage: "Gagal menjalankan retensi data.",
          networkErrorMessage: "Koneksi gagal saat menjalankan retensi data.",
        },
      );
      if (!res.ok) {
        showFeedback({ kind: "error", text: res.message });
        return;
      }
      if (res.data.summary) {
        const summary = res.data.summary;
        setLastRetentionReport({
          ranAt: new Date().toISOString(),
          source: "admin",
          dryRun: summary.dryRun,
          dryRunOnlyEnforced: summary.dryRunOnlyEnforced,
          anonymizedTickets: summary.anonymizedTickets,
          anonymizedTelegramNotifications: summary.anonymizedTelegramNotifications,
          purgedTelegramNotifications: summary.purgedTelegramNotifications,
          deletedReturnPhotos: summary.deletedReturnPhotos,
          reconciledOrphanPhotos: summary.reconciledOrphanPhotos,
          orphanStorageObjectsSample: summary.orphanStorageObjects.slice(0, 20),
          rolledUpClicks: summary.rolledUpClicks,
          purgedTickets: summary.purgedTickets,
          purgedRateLimits: summary.purgedRateLimits,
        });
      }
      setRetentionPreview(null);
      showFeedback({ kind: "ok", text: res.data.message ?? "Retensi data selesai dijalankan." });
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <div className="space-y-6">
      {!isSuperAdmin ? (
        <div className="border-gold-400 bg-gold-50 text-foreground flex items-start gap-2.5 rounded-xl border p-4 text-xs leading-relaxed">
          <AlertCircle className="text-gold-800 mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <p>
            Kamu masuk dengan peran <strong>Operator / CP</strong>. Kamu dapat melihat seluruh
            pengaturan di halaman ini, namun hanya akun berstatus <strong>Admin</strong> yang dapat
            menyimpan perubahan atau mengelola whitelist pengurus.
          </p>
        </div>
      ) : null}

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
          <span>{feedback.text}</span>
        </div>
      ) : null}

      {/* Sub-tabs */}
      <div className="border-border bg-surface grid grid-cols-2 gap-2 rounded-2xl border p-2 sm:grid-cols-4">
        {(
          [
            { key: "options", label: "Pilihan Form", icon: ListChecks },
            { key: "contacts", label: "Kontak CP", icon: Phone },
            { key: "admins", label: "Whitelist Admin", icon: ShieldCheck },
            { key: "retention", label: "Shortener & Retensi", icon: Database },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => {
                setTab(item.key);
                setFeedback(null);
              }}
              className={cn(
                "flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 py-2 text-xs font-bold transition-colors sm:text-sm",
                active ? "bg-navy-900 text-white" : "text-foreground hover:bg-surface-subtle",
              )}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* =====================================================================
          TAB 1: PILIHAN FORM (DEPARTEMEN, JENIS SURAT, DESAIN, PUBLIKASI)
         ===================================================================== */}
      {tab === "options" ? (
        <div className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-2">
            {OPTION_GROUPS.map((group) => {
              const items: FormOptionItem[] = settings[group.key];
              return (
                <Card key={group.key}>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">{group.title}</CardTitle>
                    <CardDescription>
                      Pilihan yang aktif akan langsung muncul di formulir publik.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex gap-2">
                      <Input
                        placeholder={group.placeholder}
                        value={newOptionText[group.key]}
                        disabled={!isSuperAdmin}
                        onChange={(e) =>
                          setNewOptionText((prev) => ({ ...prev, [group.key]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            addOptionItem(group.key);
                          }
                        }}
                      />
                      <Button
                        type="button"
                        variant="outline"
                        disabled={!isSuperAdmin}
                        onClick={() => addOptionItem(group.key)}
                      >
                        <Plus className="size-4" aria-hidden="true" />
                        <span>Tambah</span>
                      </Button>
                    </div>

                    <ul className="space-y-1.5">
                      {items.map((opt, idx) => (
                        <li
                          key={`${opt.value}-${idx}`}
                          className="border-border bg-surface-subtle/50 flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                        >
                          <span
                            className={cn(
                              "font-semibold",
                              opt.active === false ? "text-foreground-muted line-through" : "",
                            )}
                          >
                            {opt.label}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={!isSuperAdmin}
                              onClick={() => toggleOptionActive(group.key, idx)}
                              className="text-navy-700 font-semibold hover:underline disabled:opacity-40"
                            >
                              {opt.active === false ? "Aktifkan" : "Nonaktifkan"}
                            </button>
                            <button
                              type="button"
                              disabled={!isSuperAdmin}
                              onClick={() => removeOptionItem(group.key, idx)}
                              aria-label={`Hapus ${opt.label}`}
                              className="text-destructive hover:underline disabled:opacity-40"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3">
            {feedback ? (
              <span
                className={cn(
                  "text-xs font-semibold",
                  feedback.kind === "error"
                    ? "text-destructive"
                    : "text-[var(--status-success-fg)]",
                )}
              >
                {feedback.text}
              </span>
            ) : null}
            <Button
              type="button"
              variant="default"
              size="lg"
              disabled={!isSuperAdmin || busyKey === "save-settings"}
              onClick={handleSaveSettings}
            >
              {busyKey === "save-settings" ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              <span>Simpan Semua Pilihan Form</span>
            </Button>
          </div>
        </div>
      ) : null}

      {/* =====================================================================
          TAB 2: KONTAK CP & KALIMAT PEMBUKA PESAN
         ===================================================================== */}
      {tab === "contacts" ? (
        <div className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-2">
            {SERVICE_META.map((svc) => {
              const cp = settings.service_contacts[svc.key];
              const tmpl = settings.message_templates[svc.key];
              return (
                <Card key={svc.key}>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base">{svc.label}</CardTitle>
                    <CardDescription>
                      Digunakan pada tombol <strong>Kirim ke WA CP</strong> setelah peminta mengirim
                      form.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="space-y-1">
                      <label className="text-foreground block text-xs font-semibold">
                        Nama Tampilan CP
                      </label>
                      <Input
                        value={cp.name}
                        disabled={!isSuperAdmin}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            service_contacts: {
                              ...prev.service_contacts,
                              [svc.key]: {
                                ...prev.service_contacts[svc.key],
                                name: e.target.value,
                              },
                            },
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-foreground block text-xs font-semibold">
                        Nomor WhatsApp CP (contoh: 6281234567890 atau 0812...)
                      </label>
                      <Input
                        type="tel"
                        inputMode="tel"
                        placeholder="Kosongkan jika ingin peminta memilih kontak sendiri"
                        value={cp.whatsapp}
                        disabled={!isSuperAdmin}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            service_contacts: {
                              ...prev.service_contacts,
                              [svc.key]: {
                                ...prev.service_contacts[svc.key],
                                whatsapp: e.target.value,
                              },
                            },
                          }))
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-foreground block text-xs font-semibold">
                        Kalimat Pembuka Pesan WhatsApp
                      </label>
                      <Input
                        value={tmpl.intro}
                        disabled={!isSuperAdmin}
                        onChange={(e) =>
                          setSettings((prev) => ({
                            ...prev,
                            message_templates: {
                              ...prev.message_templates,
                              [svc.key]: { intro: e.target.value },
                            },
                          }))
                        }
                      />
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <Card>
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-base">Routing Grup &amp; Topik Telegram</CardTitle>
                  <CardDescription>
                    Pengaturan grup CP, topik layanan, dan penerima alert kuota dikelola di menu
                    Telegram.
                  </CardDescription>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href="/admin/telegram">
                    <span>Buka Pengaturan Telegram</span>
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </Link>
                </Button>
              </div>
            </CardHeader>
          </Card>

          <div className="flex flex-wrap items-center justify-end gap-3">
            {feedback ? (
              <span
                className={cn(
                  "text-xs font-semibold",
                  feedback.kind === "error"
                    ? "text-destructive"
                    : "text-[var(--status-success-fg)]",
                )}
              >
                {feedback.text}
              </span>
            ) : null}
            <Button
              type="button"
              variant="default"
              size="lg"
              disabled={!isSuperAdmin || busyKey === "save-settings"}
              onClick={handleSaveSettings}
            >
              {busyKey === "save-settings" ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              <span>Simpan Kontak &amp; Pesan</span>
            </Button>
          </div>
        </div>
      ) : null}

      {/* =====================================================================
          TAB 3: WHITELIST ADMIN & PERAN
         ===================================================================== */}
      {tab === "admins" ? (
        <div className="space-y-5">
          {isSuperAdmin ? (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  <UserPlus className="text-navy-700 size-4" aria-hidden="true" />
                  <span>Tambah Pengurus Baru ke Whitelist</span>
                </CardTitle>
                <CardDescription>
                  Begitu email Google ditambahkan di sini, pengurus baru dapat langsung masuk ke{" "}
                  <code className="font-mono">/admin</code> tanpa restart atau perubahan kode.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleAddAdmin} className="grid gap-3 sm:grid-cols-5">
                  <Input
                    type="email"
                    required
                    placeholder="email.pengurus@gmail.com"
                    value={newAdminEmail}
                    onChange={(e) => setNewAdminEmail(e.target.value)}
                    className="sm:col-span-2"
                  />
                  <Input
                    type="text"
                    required
                    placeholder="Nama Pengurus"
                    value={newAdminName}
                    onChange={(e) => setNewAdminName(e.target.value)}
                  />
                  <Input
                    type="text"
                    inputMode="numeric"
                    placeholder="ID Telegram (opsional)"
                    aria-label="ID Telegram pengurus baru"
                    value={newAdminTelegramId}
                    onChange={(e) =>
                      setNewAdminTelegramId(e.target.value.replace(/\D/g, "").slice(0, 15))
                    }
                    className="font-mono"
                  />
                  <div className="flex gap-2">
                    <select
                      aria-label="Peran pengurus baru"
                      value={newAdminRole}
                      onChange={(e) => setNewAdminRole(e.target.value as AdminRole)}
                      className="border-border-strong bg-surface text-foreground min-h-11 flex-1 rounded-[10px] border px-2.5 text-xs font-semibold"
                    >
                      <option value="operator">Operator / CP</option>
                      <option value="admin">Admin Penuh</option>
                    </select>
                    <Button type="submit" variant="gold" disabled={busyKey === "add-admin"}>
                      {busyKey === "add-admin" ? (
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Plus className="size-4" aria-hidden="true" />
                      )}
                      <span>Tambah</span>
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Daftar Pengurus Terdaftar ({admins.length})
              </CardTitle>
              <CardDescription>
                <strong>Admin Penuh</strong> dapat mengubah pengaturan &amp; daftar pengurus.{" "}
                <strong>Operator / CP</strong> dapat mengelola tiket, shortener, dan inventaris.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {admins.map((item) => {
                const isSelf = item.id === currentAdminId;
                return (
                  <div
                    key={item.id}
                    className="border-border bg-surface flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-navy-900 text-sm font-bold">{item.name}</p>
                        <StatusBadge status={item.active ? "aktif" : "nonaktif"} />
                        <span className="border-navy-200 bg-navy-50 text-navy-900 rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase">
                          {item.role === "admin" ? "Admin" : "Operator"}
                        </span>
                        {isSelf ? (
                          <span className="text-foreground-muted text-[11px] font-semibold">
                            (Akun kamu)
                          </span>
                        ) : null}
                      </div>
                      <p className="text-foreground-muted truncate font-mono text-xs">
                        {item.email}
                      </p>
                      <p className="text-foreground-muted font-mono text-[11px]">
                        ID Telegram:{" "}
                        <span className="text-foreground font-semibold">
                          {item.telegramUserId ?? "Belum dihubungkan"}
                        </span>
                      </p>
                    </div>

                    {isSuperAdmin ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex items-center gap-1.5">
                          <Input
                            type="text"
                            inputMode="numeric"
                            aria-label={`ID Telegram ${item.name}`}
                            placeholder="ID Telegram"
                            value={telegramIdDrafts[item.id] ?? ""}
                            onChange={(e) =>
                              setTelegramIdDrafts((prev) => ({
                                ...prev,
                                [item.id]: e.target.value.replace(/\D/g, "").slice(0, 15),
                              }))
                            }
                            className="h-9 w-36 font-mono text-xs"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={busyKey === `admin:${item.id}`}
                            onClick={() =>
                              handlePatchAdmin(item.id, {
                                telegramUserId: (telegramIdDrafts[item.id] ?? "").trim() || null,
                              })
                            }
                          >
                            Simpan ID
                          </Button>
                        </div>
                        {!isSelf ? (
                          <>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busyKey === `admin:${item.id}`}
                              onClick={() =>
                                handlePatchAdmin(item.id, {
                                  role: item.role === "admin" ? "operator" : "admin",
                                })
                              }
                            >
                              {item.role === "admin" ? "Jadikan Operator" : "Jadikan Admin"}
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={busyKey === `admin:${item.id}`}
                              onClick={() => handlePatchAdmin(item.id, { active: !item.active })}
                            >
                              {item.active ? "Nonaktifkan" : "Aktifkan"}
                            </Button>

                            {confirmDeleteAdminId === item.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="sm"
                                  disabled={busyKey === `del-admin:${item.id}`}
                                  onClick={() => handleDeleteAdmin(item.id)}
                                >
                                  Yakin Hapus
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setConfirmDeleteAdminId(null)}
                                >
                                  Batal
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="text-destructive hover:text-destructive"
                                onClick={() => setConfirmDeleteAdminId(item.id)}
                              >
                                <Trash2 className="size-3.5" aria-hidden="true" />
                                <span>Hapus</span>
                              </Button>
                            )}
                          </>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* =====================================================================
          TAB 4: SHORTENER, KEBIJAKAN INVENTARIS & RETENSI DATA
         ===================================================================== */}
      {tab === "retention" ? (
        <div className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-2">
            {/* Reserved Slugs */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Slug Dicadangkan (Shortener)</CardTitle>
                <CardDescription>
                  Slug berikut tidak boleh dipakai sebagai alias shortlink. Rute sistem inti selalu
                  dilindungi otomatis.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex gap-2">
                  <Input
                    placeholder="Contoh: pendaftaran-2026"
                    value={newSlug}
                    disabled={!isSuperAdmin}
                    onChange={(e) => setNewSlug(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!isSuperAdmin}
                    onClick={() => {
                      const clean = newSlug
                        .trim()
                        .toLowerCase()
                        .replace(/[^a-z0-9-]/g, "");
                      if (!clean) return;
                      if (!settings.reserved_slugs.includes(clean)) {
                        setSettings((p) => ({
                          ...p,
                          reserved_slugs: [...p.reserved_slugs, clean],
                        }));
                      }
                      setNewSlug("");
                    }}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Tambah</span>
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {settings.reserved_slugs.map((slug) => (
                    <span
                      key={slug}
                      className="border-border bg-surface-subtle inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold"
                    >
                      <span>/{slug}</span>
                      {isSuperAdmin ? (
                        <button
                          type="button"
                          aria-label={`Hapus slug ${slug}`}
                          onClick={() =>
                            setSettings((p) => ({
                              ...p,
                              reserved_slugs: p.reserved_slugs.filter((s) => s !== slug),
                            }))
                          }
                          className="text-foreground-muted hover:text-destructive"
                        >
                          ×
                        </button>
                      ) : null}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Blocked Domains */}
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">Domain Tujuan Diblokir</CardTitle>
                <CardDescription>
                  Shortener akan menolak URL tujuan dari domain berikut untuk mencegah phishing atau
                  rantai redirect.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex gap-2">
                  <Input
                    placeholder="Contoh: bit.ly"
                    value={newBlockedDomain}
                    disabled={!isSuperAdmin}
                    onChange={(e) => setNewBlockedDomain(e.target.value)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={!isSuperAdmin}
                    onClick={() => {
                      const clean = newBlockedDomain
                        .trim()
                        .toLowerCase()
                        .replace(/^https?:\/\//, "")
                        .replace(/^www\./, "")
                        .split("/")[0];
                      if (!clean) return;
                      if (!settings.blocked_domains.includes(clean)) {
                        setSettings((p) => ({
                          ...p,
                          blocked_domains: [...p.blocked_domains, clean],
                        }));
                      }
                      setNewBlockedDomain("");
                    }}
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Tambah</span>
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {settings.blocked_domains.map((dom) => (
                    <span
                      key={dom}
                      className="border-border bg-surface-subtle inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs font-semibold"
                    >
                      <span>{dom}</span>
                      {isSuperAdmin ? (
                        <button
                          type="button"
                          aria-label={`Hapus domain ${dom}`}
                          onClick={() =>
                            setSettings((p) => ({
                              ...p,
                              blocked_domains: p.blocked_domains.filter((d) => d !== dom),
                            }))
                          }
                          className="text-foreground-muted hover:text-destructive"
                        >
                          ×
                        </button>
                      ) : null}
                    </span>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Retention Policy & Inventory Policy */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">
                Masa Simpan Data (Retensi Otomatis) &amp; Inventaris
              </CardTitle>
              <CardDescription>
                Cron harian berjalan otomatis setiap hari. Tiket yang ditandai{" "}
                <strong>Tahan Data</strong> selalu dikecualikan dari anonimisasi maupun penghapusan.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <label className="text-foreground block text-xs font-semibold">
                    Hapus Tiket Lama (Hari)
                  </label>
                  <Input
                    type="number"
                    min={30}
                    max={3650}
                    disabled={!isSuperAdmin}
                    value={settings.retention_policy.ticketRetentionDays}
                    onChange={(e) =>
                      setSettings((p) => ({
                        ...p,
                        retention_policy: {
                          ...p.retention_policy,
                          ticketRetentionDays: Number(e.target.value) || 730,
                        },
                      }))
                    }
                  />
                  <p className="text-foreground-muted text-[11px]">Bawaan: 730 hari (2 tahun)</p>
                </div>

                <div className="space-y-1">
                  <label className="text-foreground block text-xs font-semibold">
                    Anonimkan Kontak (Hari)
                  </label>
                  <Input
                    type="number"
                    min={7}
                    max={1825}
                    disabled={!isSuperAdmin}
                    value={settings.retention_policy.contactAnonymizeAfterDays}
                    onChange={(e) =>
                      setSettings((p) => ({
                        ...p,
                        retention_policy: {
                          ...p.retention_policy,
                          contactAnonymizeAfterDays: Number(e.target.value) || 180,
                        },
                      }))
                    }
                  />
                  <p className="text-foreground-muted text-[11px]">Bawaan: 180 hari (6 bulan)</p>
                </div>

                <div className="space-y-1">
                  <label className="text-foreground block text-xs font-semibold">
                    Hapus Foto Bukti (Hari)
                  </label>
                  <Input
                    type="number"
                    min={7}
                    max={1825}
                    disabled={!isSuperAdmin}
                    value={settings.retention_policy.returnPhotoRetentionDays}
                    onChange={(e) =>
                      setSettings((p) => ({
                        ...p,
                        retention_policy: {
                          ...p.retention_policy,
                          returnPhotoRetentionDays: Number(e.target.value) || 90,
                        },
                      }))
                    }
                  />
                  <p className="text-foreground-muted text-[11px]">Bawaan: 90 hari (3 bulan)</p>
                </div>

                <div className="space-y-1">
                  <label className="text-foreground block text-xs font-semibold">
                    Ringkas Klik Mentah (Hari)
                  </label>
                  <Input
                    type="number"
                    min={30}
                    max={1825}
                    disabled={!isSuperAdmin}
                    value={settings.retention_policy.rawClickRetentionDays}
                    onChange={(e) =>
                      setSettings((p) => ({
                        ...p,
                        retention_policy: {
                          ...p.retention_policy,
                          rawClickRetentionDays: Number(e.target.value) || 365,
                        },
                      }))
                    }
                  />
                  <p className="text-foreground-muted text-[11px]">Bawaan: 365 hari (12 bulan)</p>
                </div>
              </div>

              <label className="border-gold-400 bg-gold-50/60 flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-xs">
                <input
                  type="checkbox"
                  disabled={!isSuperAdmin || retentionDryRunEnvLocked}
                  checked={effectiveDryRunOnly}
                  onChange={(e) =>
                    setSettings((p) => ({
                      ...p,
                      retention_policy: {
                        ...p.retention_policy,
                        dryRunOnly: e.target.checked,
                      },
                    }))
                  }
                  className="accent-navy-700 mt-0.5 size-4 shrink-0"
                />
                <span>
                  <strong className="text-navy-900 block">
                    Mode Laporan Saja / Dry-Run Only (bawaan aktif)
                  </strong>
                  <span className="text-foreground-muted">
                    Selama aktif, cron retensi harian dan rekonsiliasi Storage hanya mencatat
                    laporan tanpa mengubah atau menghapus data apa pun.{" "}
                    {retentionDryRunEnvLocked ? (
                      <strong className="text-navy-900">
                        (Dikunci aktif oleh env RETENTION_DRY_RUN_ONLY=true di server.)
                      </strong>
                    ) : (
                      "Matikan lalu simpan hanya setelah angka pratinjau dry-run diverifikasi."
                    )}
                  </span>
                </span>
              </label>

              {lastRetentionReport ? (
                <div className="border-border bg-surface-subtle/60 space-y-2 rounded-xl border p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-navy-900 font-bold">
                      Laporan Retensi Terakhir (
                      {lastRetentionReport.dryRun ? "Dry-Run / Tanpa Ubah Data" : "Eksekusi Nyata"})
                    </p>
                    <span className="text-foreground-muted font-mono text-[11px]">
                      {new Intl.DateTimeFormat("id-ID", {
                        timeZone: "Asia/Jakarta",
                        dateStyle: "medium",
                        timeStyle: "short",
                      }).format(new Date(lastRetentionReport.ranAt))}{" "}
                      WIB · Sumber:{" "}
                      {lastRetentionReport.source === "cron" ? "Cron Harian" : "Admin"}
                    </span>
                  </div>
                  <ul className="text-foreground grid gap-1 sm:grid-cols-2">
                    <li>
                      Kontak dianonimkan: <strong>{lastRetentionReport.anonymizedTickets}</strong>{" "}
                      tiket
                    </li>
                    <li>
                      Telegram dianonimkan / dihapus:{" "}
                      <strong>{lastRetentionReport.anonymizedTelegramNotifications}</strong> /{" "}
                      <strong>{lastRetentionReport.purgedTelegramNotifications}</strong> baris
                    </li>
                    <li>
                      Foto bukti: <strong>{lastRetentionReport.deletedReturnPhotos}</strong> file
                    </li>
                    <li>
                      Objek Storage yatim:{" "}
                      <strong>{lastRetentionReport.reconciledOrphanPhotos}</strong> file
                    </li>
                    <li>
                      Klik mentah diringkas: <strong>{lastRetentionReport.rolledUpClicks}</strong>{" "}
                      klik
                    </li>
                    <li>
                      Tiket kedaluwarsa: <strong>{lastRetentionReport.purgedTickets}</strong> tiket
                    </li>
                  </ul>
                </div>
              ) : null}

              <label className="border-border bg-surface-subtle/60 flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-xs">
                <input
                  type="checkbox"
                  disabled={!isSuperAdmin}
                  checked={settings.inventory_policy.requireApproval}
                  onChange={(e) =>
                    setSettings((p) => ({
                      ...p,
                      inventory_policy: {
                        ...p.inventory_policy,
                        requireApproval: e.target.checked,
                      },
                    }))
                  }
                  className="accent-navy-700 mt-0.5 size-4 shrink-0"
                />
                <span>
                  <strong className="text-navy-900 block">
                    Peminjaman inventaris butuh persetujuan PJ (default mati)
                  </strong>
                  <span className="text-foreground-muted">
                    Tersinkron langsung dengan pengaturan di menu Inventaris.
                  </span>
                </span>
              </label>

              <div className="border-border space-y-4 border-t pt-4">
                {isSuperAdmin && retentionPreview ? (
                  <div className="border-gold-400 bg-gold-50/70 space-y-3 rounded-xl border p-4 text-xs">
                    <p className="text-navy-900 font-bold">
                      Pratinjau Dry-Run Retensi (Belum Ada Data yang Diubah)
                    </p>
                    <ul className="text-foreground grid gap-1.5 sm:grid-cols-2">
                      <li>
                        Kontak akan dianonimkan:{" "}
                        <strong>{retentionPreview.anonymizedTickets}</strong> tiket
                      </li>
                      <li>
                        Notifikasi Telegram dianonimkan / dihapus:{" "}
                        <strong>{retentionPreview.anonymizedTelegramNotifications}</strong> /{" "}
                        <strong>{retentionPreview.purgedTelegramNotifications}</strong> baris
                      </li>
                      <li>
                        Foto bukti akan dihapus:{" "}
                        <strong>{retentionPreview.deletedReturnPhotos}</strong> file
                      </li>
                      <li>
                        Objek Storage yatim akan dibersihkan:{" "}
                        <strong>{retentionPreview.reconciledOrphanPhotos}</strong> file
                      </li>
                      <li>
                        Klik mentah akan diringkas:{" "}
                        <strong>{retentionPreview.rolledUpClicks}</strong> klik
                      </li>
                      <li>
                        Tiket kedaluwarsa akan dihapus:{" "}
                        <strong>{retentionPreview.purgedTickets}</strong> tiket
                      </li>
                    </ul>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={busyKey === "run-retention" || effectiveDryRunOnly}
                        onClick={handleRunRetentionNow}
                      >
                        {busyKey === "run-retention" ? (
                          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : null}
                        <span>
                          {effectiveDryRunOnly
                            ? "Nonaktifkan Dry-Run Only Dulu untuk Eksekusi"
                            : "Eksekusi Retensi Sekarang"}
                        </span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setRetentionPreview(null)}
                      >
                        Batal
                      </Button>
                    </div>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-3">
                  {isSuperAdmin ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={busyKey === "dry-run-retention" || busyKey === "run-retention"}
                        onClick={handlePreviewRetentionDryRun}
                      >
                        {busyKey === "dry-run-retention" ? (
                          <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <RefreshCw className="size-3.5" aria-hidden="true" />
                        )}
                        <span>Simulasi Dry-Run Retensi</span>
                      </Button>
                      <Button asChild variant="outline" size="sm">
                        <a href="/api/admin/export/config" download>
                          <Save className="size-3.5" aria-hidden="true" />
                          <span>Ekspor Cadangan JSON</span>
                        </a>
                      </Button>
                    </div>
                  ) : (
                    <span />
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-3">
                    {feedback ? (
                      <span
                        className={cn(
                          "text-xs font-semibold",
                          feedback.kind === "error"
                            ? "text-destructive"
                            : "text-[var(--status-success-fg)]",
                        )}
                      >
                        {feedback.text}
                      </span>
                    ) : null}
                    <Button
                      type="button"
                      variant="default"
                      size="lg"
                      disabled={!isSuperAdmin || busyKey === "save-settings"}
                      onClick={handleSaveSettings}
                    >
                      {busyKey === "save-settings" ? (
                        <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Save className="size-4" aria-hidden="true" />
                      )}
                      <span>Simpan Pengaturan Retensi &amp; Shortener</span>
                    </Button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
