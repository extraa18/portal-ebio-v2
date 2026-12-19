"use client";

import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ExternalLink,
  Info,
  LoaderCircle,
  Plus,
  RotateCcw,
  Save,
  Search,
  Send,
  Trash2,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import {
  buildWizardHistoryState,
  resolveWizardStepFromHistoryState,
} from "@/components/forms/wizard-history";
import { CopyUrlButton } from "@/components/shortener/copy-url-button";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  clearAllSavedFormData,
  DRAFT_TTL_MS,
  getDraftStorageKey,
  parseExpiringRecord,
  PROFILE_STORAGE_KEY,
  PROFILE_TTL_MS,
  readRawExpiringStorage,
  removeExpiringRecord,
  subscribeRequesterStorage,
  writeExpiringRecord,
} from "@/lib/requester-storage";
import {
  clearLastSubmission,
  isValidServiceTicketResult,
  parseSubmissionCache,
  readRawSubmissionCache,
  saveLastSubmission,
  subscribeSubmissionCache,
} from "@/lib/submission-cache";
import { fetchJsonWithFeedback } from "@/lib/client-fetch";
import { revealFeedbackElement, useScrollToFeedback } from "@/lib/use-feedback-scroll";
import { cn } from "@/lib/utils";
import type { DynamicOptionsMap, FormFieldConfig, ServiceFormConfig } from "@/modules/forms/types";
import {
  getTodayWibDateString,
  isTightDeadlineWib,
  validateFormSubmission,
} from "@/modules/forms/validators";
import { formatHumanDateId } from "@/modules/tickets/message-template";
import type { CreateServiceTicketResult } from "@/modules/tickets/service";

interface FormWizardProps {
  config: ServiceFormConfig;
  dynamicOptions: DynamicOptionsMap;
  submitEndpoint: string;
}

export function FormWizard({ config, dynamicOptions, submitEndpoint }: FormWizardProps) {
  const draftStorageKey = getDraftStorageKey(config.service);

  // Subscribe to expiring browser draft (24h TTL) & remembered profile (30d TTL) safely (F-41)
  const rawDraftJson = useSyncExternalStore(
    subscribeRequesterStorage,
    () => readRawExpiringStorage(draftStorageKey, DRAFT_TTL_MS),
    () => "",
  );
  const rawProfileJson = useSyncExternalStore(
    subscribeRequesterStorage,
    () => readRawExpiringStorage(PROFILE_STORAGE_KEY, PROFILE_TTL_MS),
    () => "",
  );
  const rawCachedResult = useSyncExternalStore(
    subscribeSubmissionCache,
    () => readRawSubmissionCache(config.service),
    () => "",
  );

  const [sessionValues, setSessionValues] = useState<Record<string, unknown>>({});
  const [step, setStep] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [formErrorSeq, setFormErrorSeq] = useState(0);
  const [freshSuccessSeq, setFreshSuccessSeq] = useState(0);
  const [clearNotice, setClearNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [submittedResult, setSubmittedResult] = useState<CreateServiceTicketResult | null>(null);
  const [urlDraftInput, setUrlDraftInput] = useState<Record<string, string>>({});

  const cachedSubmittedResult = useMemo(
    () => parseSubmissionCache(rawCachedResult, isValidServiceTicketResult),
    [rawCachedResult],
  );
  const activeSubmittedResult = submittedResult ?? cachedSubmittedResult;

  const stepHeadingRef = useRef<HTMLHeadingElement>(null);
  const successHeadingRef = useRef<HTMLHeadingElement>(null);
  const formErrorRef = useScrollToFeedback<HTMLDivElement>(formErrorSeq, { block: "center" });
  const successCardRef = useScrollToFeedback<HTMLElement>(freshSuccessSeq, {
    block: "start",
    enabled: submittedResult !== null,
  });

  const storedDraft = useMemo(
    () => parseExpiringRecord(rawDraftJson, DRAFT_TTL_MS),
    [rawDraftJson],
  );
  const storedProfile = useMemo(
    () => parseExpiringRecord(rawProfileJson, PROFILE_TTL_MS),
    [rawProfileJson],
  );

  const hasSavedDraft = useMemo(() => Object.keys(storedDraft).length > 0, [storedDraft]);

  // Build baseline defaults from remembered profile -> saved draft -> live edits
  const values = useMemo(() => {
    const base: Record<string, unknown> = {};
    for (const field of config.fields) {
      if (field.type === "checkbox") {
        base[field.name] = false;
      } else if (field.type === "multi-tiles" || field.type === "url-list") {
        base[field.name] = [];
      } else {
        base[field.name] = "";
      }

      if (field.rememberKey && storedProfile[field.rememberKey] !== undefined) {
        const rememberedVal = storedProfile[field.rememberKey];
        // For dynamic option fields, only prefill remembered value if it is still an active option
        if (field.type === "radio-tiles" && field.dynamicOptionsKey) {
          const activeSet = new Set(
            (dynamicOptions[field.dynamicOptionsKey] ?? []).map((o) => o.value),
          );
          if (typeof rememberedVal === "string" && activeSet.has(rememberedVal)) {
            base[field.name] = rememberedVal;
          }
        } else {
          base[field.name] = rememberedVal;
        }
      }
    }

    return {
      ...base,
      ...storedDraft,
      ...sessionValues,
    };
  }, [config.fields, dynamicOptions, storedProfile, storedDraft, sessionValues]);

  const todayWib = useMemo(() => getTodayWibDateString(), []);
  const currentStepConfig = config.steps[step] ??
    config.steps[0] ?? {
      title: config.title,
      description: config.subtitle,
    };
  const currentStepFields = useMemo(
    () => config.fields.filter((f) => f.step === step),
    [config.fields, step],
  );
  const stepRequestsContactOrNrp = useMemo(
    () =>
      currentStepFields.some(
        (f) =>
          f.isPii &&
          (f.type === "tel" ||
            f.rememberKey === "pjNrp" ||
            f.rememberKey === "pjWhatsapp" ||
            /nrp|kontak|whatsapp/i.test(f.name)),
      ),
    [currentStepFields],
  );
  const isLastStep = step === config.steps.length - 1;

  const focusStepHeading = useCallback(() => {
    requestAnimationFrame(() => {
      stepHeadingRef.current?.focus();
    });
  }, []);

  const focusFirstErrorField = useCallback((errors: Record<string, string>) => {
    const firstFieldName = Object.keys(errors)[0];
    if (!firstFieldName) return;
    requestAnimationFrame(() => {
      const el = document.getElementById(`field-${firstFieldName}`);
      if (el) {
        revealFeedbackElement(el, {
          block: "center",
          focus: true,
          blurActiveInput: false,
        });
      }
    });
  }, []);

  function updateField(name: string, nextVal: unknown) {
    const merged = { ...values, [name]: nextVal };
    setSessionValues(merged);
    writeExpiringRecord(draftStorageKey, merged);
    if (clearNotice) setClearNotice(null);

    if (fieldErrors[name]) {
      setFieldErrors((prev) => {
        const copy = { ...prev };
        delete copy[name];
        return copy;
      });
    }
    if (formError) setFormError(null);
  }

  function validateSingleField(field: FormFieldConfig, latestValues: Record<string, unknown>) {
    const outcome = validateFormSubmission(config, latestValues, dynamicOptions, {
      step: field.step,
    });
    if (outcome.ok) {
      setFieldErrors((prev) => {
        if (!prev[field.name]) return prev;
        const copy = { ...prev };
        delete copy[field.name];
        return copy;
      });
      return;
    }

    const msg = outcome.fieldErrors[field.name];
    setFieldErrors((prev) => {
      if (!msg && !prev[field.name]) return prev;
      const copy = { ...prev };
      if (msg) {
        copy[field.name] = msg;
      } else {
        delete copy[field.name];
      }
      return copy;
    });
  }

  const dueDateLabel = useMemo(() => {
    if (!config.dueDateField) return "Batas Tanggal";
    const field = config.fields.find((f) => f.name === config.dueDateField);
    return field?.messageLabel ?? field?.label ?? "Batas Tanggal";
  }, [config.dueDateField, config.fields]);

  const flushPendingUrls = useCallback((): Record<string, unknown> => {
    let changed = false;
    const nextValues: Record<string, unknown> = { ...values };
    const clearedDrafts: Record<string, string> = {};

    for (const field of config.fields) {
      if (field.type !== "url-list") continue;
      const pending = (urlDraftInput[field.name] ?? "").trim();
      if (!pending) continue;
      const existing = Array.isArray(nextValues[field.name])
        ? (nextValues[field.name] as string[])
        : [];
      if (!existing.includes(pending)) {
        nextValues[field.name] = [...existing, pending];
        changed = true;
      }
      clearedDrafts[field.name] = "";
    }

    if (changed || Object.keys(clearedDrafts).length > 0) {
      setSessionValues(nextValues);
      writeExpiringRecord(draftStorageKey, nextValues);
      setUrlDraftInput((prev) => ({ ...prev, ...clearedDrafts }));
    }

    return nextValues;
  }, [config.fields, draftStorageKey, urlDraftInput, values]);

  function addUrlItem(fieldName: string, currentItems: string[]) {
    const trimmed = (urlDraftInput[fieldName] ?? "").trim();
    if (!trimmed) return;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        setFieldErrors((prev) => ({
          ...prev,
          [fieldName]: "Tautan harus diawali https:// atau http://.",
        }));
        return;
      }
    } catch {
      setFieldErrors((prev) => ({
        ...prev,
        [fieldName]: "Format tautan belum valid. Sertakan awalan https://.",
      }));
      return;
    }

    if (currentItems.includes(trimmed)) {
      setUrlDraftInput((prev) => ({ ...prev, [fieldName]: "" }));
      return;
    }

    updateField(fieldName, [...currentItems, trimmed]);
    setUrlDraftInput((prev) => ({ ...prev, [fieldName]: "" }));
  }

  useEffect(() => {
    const maxStep = Math.max(0, config.steps.length - 1);
    const handlePopState = (event: PopStateEvent) => {
      const targetStep = resolveWizardStepFromHistoryState(event.state, config.service, maxStep);
      setFormError(null);
      setStep(targetStep);
      focusStepHeading();
    };
    window.addEventListener("popstate", handlePopState);
    return () => {
      window.removeEventListener("popstate", handlePopState);
    };
  }, [config.service, config.steps.length, focusStepHeading]);

  function pushStepHistory(nextStep: number) {
    if (typeof window === "undefined") return;
    try {
      const nextState = buildWizardHistoryState(window.history.state, config.service, nextStep);
      window.history.pushState(nextState, "");
    } catch {
      // Ignore history restrictions in sandboxed frames
    }
  }

  function handleNextStep() {
    setFormError(null);
    const mergedValues = flushPendingUrls();
    const outcome = validateFormSubmission(config, mergedValues, dynamicOptions, { step });
    if (!outcome.ok) {
      setFieldErrors(outcome.fieldErrors);
      focusFirstErrorField(outcome.fieldErrors);
      return;
    }

    const nextStep = Math.min(step + 1, config.steps.length - 1);
    setFieldErrors({});
    setStep(nextStep);
    if (nextStep !== step) {
      pushStepHistory(nextStep);
    }
    focusStepHeading();
  }

  function handlePrevStep() {
    setFormError(null);
    if (step > 0 && typeof window !== "undefined") {
      const currentHistoryStep = resolveWizardStepFromHistoryState(
        window.history.state,
        config.service,
        config.steps.length - 1,
      );
      if (currentHistoryStep === step) {
        window.history.back();
        return;
      }
    }
    setStep((prev) => Math.max(prev - 1, 0));
    focusStepHeading();
  }

  function handleJumpToStep(targetIndex: number) {
    if (targetIndex === step) return;
    if (targetIndex < step) {
      setFormError(null);
      setStep(targetIndex);
      pushStepHistory(targetIndex);
      focusStepHeading();
      return;
    }
    // Only allow jumping forward if all intermediate steps validate
    for (let i = step; i < targetIndex; i++) {
      const outcome = validateFormSubmission(config, values, dynamicOptions, { step: i });
      if (!outcome.ok) {
        setStep(i);
        setFieldErrors(outcome.fieldErrors);
        focusFirstErrorField(outcome.fieldErrors);
        return;
      }
    }
    setFieldErrors({});
    setStep(targetIndex);
    pushStepHistory(targetIndex);
    focusStepHeading();
  }

  function handleClearAllSavedData() {
    clearAllSavedFormData();
    const resetValues: Record<string, unknown> = {};
    for (const field of config.fields) {
      if (field.type === "checkbox") resetValues[field.name] = false;
      else if (field.type === "multi-tiles" || field.type === "url-list")
        resetValues[field.name] = [];
      else resetValues[field.name] = "";
    }
    setSubmittedResult(null);
    setSessionValues(resetValues);
    setUrlDraftInput({});
    setFieldErrors({});
    setFormError(null);
    setClearNotice("Data tersimpan di browser telah dihapus.");
    setStep(0);
    focusStepHeading();
  }

  function persistRememberedProfile(latestValues: Record<string, unknown>) {
    const nextProfile: Record<string, unknown> = { ...storedProfile };
    for (const field of config.fields) {
      if (!field.rememberKey) continue;
      const val = latestValues[field.name];
      if (typeof val === "string" && val.trim()) {
        nextProfile[field.rememberKey] = val.trim();
      }
    }
    writeExpiringRecord(PROFILE_STORAGE_KEY, nextProfile);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    if (!isLastStep) {
      handleNextStep();
      return;
    }

    setFormError(null);
    const mergedValues = flushPendingUrls();
    const fullValidation = validateFormSubmission(config, mergedValues, dynamicOptions);
    if (!fullValidation.ok) {
      setFieldErrors(fullValidation.fieldErrors);
      // Jump to earliest step that contains an error
      const firstErrorField = config.fields.find((f) => fullValidation.fieldErrors[f.name]);
      if (firstErrorField && firstErrorField.step !== step) {
        setStep(firstErrorField.step);
      }
      focusFirstErrorField(fullValidation.fieldErrors);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetchJsonWithFeedback<{
        ok?: boolean;
        message?: string;
        fieldErrors?: Record<string, string>;
        result?: CreateServiceTicketResult;
      }>(
        submitEndpoint,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            values: mergedValues,
            _hp: honeypot,
          }),
        },
        {
          fallbackErrorMessage: "Pengajuan belum dapat diproses. Periksa kembali isian kamu.",
          networkErrorMessage:
            "Koneksi terputus saat mengirim pengajuan. Data kamu tetap aman di draft browser — coba kirim ulang.",
        },
      );

      if (!res.ok || !res.data.result) {
        const serverFieldErrors = !res.ok ? res.data?.fieldErrors : undefined;
        const hasFieldErrors = Boolean(
          serverFieldErrors && Object.keys(serverFieldErrors).length > 0,
        );
        if (hasFieldErrors && serverFieldErrors) {
          setFieldErrors(serverFieldErrors);
          const firstErrorField = config.fields.find((f) => serverFieldErrors[f.name]);
          if (firstErrorField && firstErrorField.step !== step) {
            setStep(firstErrorField.step);
          }
          focusFirstErrorField(serverFieldErrors);
        }
        setFormError(
          !res.ok ? res.message : "Pengajuan belum dapat diproses. Periksa kembali isian kamu.",
        );
        if (!hasFieldErrors) {
          setFormErrorSeq((n) => n + 1);
        }
        return;
      }

      persistRememberedProfile(values);
      removeExpiringRecord(draftStorageKey);
      saveLastSubmission(config.service, res.data.result);
      setSessionValues({});
      setFieldErrors({});
      setSubmittedResult(res.data.result);
      setFreshSuccessSeq((n) => n + 1);
      requestAnimationFrame(() => {
        successHeadingRef.current?.focus({ preventScroll: true });
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  function handleStartAnother() {
    clearLastSubmission(config.service);
    setSubmittedResult(null);
    setSessionValues({});
    setFieldErrors({});
    setFormError(null);
    setStep(0);
    focusStepHeading();
  }

  // =========================================================================
  // Success Confirmation View (PRD Bagian 4.2 & 4.3)
  // =========================================================================
  if (activeSubmittedResult) {
    const isInMemoryResult = submittedResult !== null;
    const { ticket, publicTrackingCode, trackingPath, cpName, whatsapp } = activeSubmittedResult;
    return (
      <motion.section
        ref={successCardRef}
        tabIndex={-1}
        role="status"
        aria-live="polite"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.24, ease: "easeOut" }}
        aria-label="Konfirmasi Pengajuan Berhasil"
        className="scroll-mt-24 space-y-6 outline-none"
      >
        <Card className="border-navy-200 overflow-hidden shadow-[var(--shadow-lift)]">
          <div className="bg-navy-900 px-5 py-5 text-white sm:px-6 sm:py-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="text-gold-400 flex size-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-[var(--status-success-border)]/20">
                  <CheckCircle2 className="size-5" aria-hidden="true" />
                </span>
                <div className="space-y-1">
                  <h2
                    ref={successHeadingRef}
                    tabIndex={-1}
                    className="font-heading text-xl font-extrabold tracking-tight text-white outline-none sm:text-2xl"
                  >
                    Tiket {ticket.code} berhasil dibuat
                  </h2>
                </div>
              </div>
              <CopyUrlButton
                value={publicTrackingCode}
                label="Salin Kode Lacak"
                copiedLabel="Kode tersalin"
                variant="gold"
                size="sm"
              />
            </div>

            <p className="text-navy-100/90 mt-3 text-sm leading-relaxed">
              Simpan kode lacak{" "}
              <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-xs text-white">
                {publicTrackingCode}
              </code>{" "}
              untuk cek status, lalu kirim ke WA <strong className="text-white">{cpName}</strong>.
            </p>
          </div>

          <CardContent className="space-y-6 p-5 sm:p-6">
            {/* Compact Ticket Summary */}
            <dl className="border-border bg-surface-subtle/60 grid gap-3 rounded-xl border p-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-foreground-muted text-xs font-medium">Kegiatan</dt>
                <dd className="text-navy-900 mt-0.5 font-semibold break-words">{ticket.title}</dd>
              </div>
              {ticket.department ? (
                <div>
                  <dt className="text-foreground-muted text-xs font-medium">Departemen</dt>
                  <dd className="text-navy-900 mt-0.5 font-semibold">{ticket.department}</dd>
                </div>
              ) : null}
              {ticket.dueDate ? (
                <div>
                  <dt className="text-foreground-muted text-xs font-medium">{dueDateLabel}</dt>
                  <dd className="text-navy-900 mt-0.5 font-semibold">
                    {formatHumanDateId(ticket.dueDate)}
                  </dd>
                </div>
              ) : null}
            </dl>

            {/* Primary Actions: Kirim ke WA CP, Salin Pesan, Lacak Status */}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
              <Button asChild variant="gold" size="lg" className="w-full sm:w-auto sm:flex-1">
                <a href={whatsapp.waUrl} target="_blank" rel="noopener noreferrer">
                  <Send className="size-4" aria-hidden="true" />
                  <span>Kirim ke WA {cpName}</span>
                  <ExternalLink className="size-3.5 opacity-80" aria-hidden="true" />
                </a>
              </Button>

              {isInMemoryResult ? (
                <CopyUrlButton
                  value={whatsapp.fullMessage}
                  label="Salin Pesan Lengkap"
                  copiedLabel="Pesan tersalin"
                  variant="default"
                  size="lg"
                  className="w-full sm:w-auto"
                />
              ) : (
                <CopyUrlButton
                  value={whatsapp.waMessage}
                  label="Salin Pesan Singkat"
                  copiedLabel="Pesan tersalin"
                  variant="default"
                  size="lg"
                  className="w-full sm:w-auto"
                />
              )}

              <Button asChild variant="outline" size="lg" className="w-full sm:w-auto">
                <Link href={trackingPath}>
                  <Search className="size-4" aria-hidden="true" />
                  <span>Lacak Status</span>
                </Link>
              </Button>
            </div>

            {!whatsapp.hasCpNumber ? (
              <div className="border-gold-400/70 bg-gold-50 text-foreground flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed">
                <Info className="text-gold-800 mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>
                  Nomor WhatsApp CP belum diisi di Admin Panel. Menekan <strong>Kirim ke WA</strong>{" "}
                  akan membuka WhatsApp dengan isi pesan siap kirim agar kamu bisa memilih kontak{" "}
                  {cpName} secara langsung.
                </p>
              </div>
            ) : null}

            {isInMemoryResult && whatsapp.wasCompacted ? (
              <div className="border-navy-200 bg-navy-50/70 text-navy-900 flex items-start gap-2.5 rounded-xl border p-3.5 text-xs leading-relaxed">
                <Info className="text-navy-700 mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <p>
                  Karena isi keterangan cukup panjang, tombol <strong>Kirim ke WA</strong> membawa
                  versi ringkas + tautan tiket agar tidak terpotong oleh browser HP. Gunakan tombol{" "}
                  <strong>Salin Pesan Lengkap</strong> bila ingin menempelkan versi lengkap di
                  bawah.
                </p>
              </div>
            ) : null}

            {/* Formatted Message Preview */}
            <div className="space-y-2">
              <h3 className="font-heading text-navy-900 text-sm font-bold">
                {isInMemoryResult
                  ? "Pratinjau Pesan WhatsApp"
                  : "Ringkasan Pesan WhatsApp (Non-PII)"}
              </h3>
              <pre className="border-border bg-background text-foreground max-h-80 overflow-y-auto rounded-xl border p-4 font-sans text-xs leading-relaxed break-words whitespace-pre-wrap sm:text-sm">
                {isInMemoryResult ? whatsapp.fullMessage : whatsapp.waMessage}
              </pre>
            </div>

            <div className="border-border flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <Button type="button" variant="ghost" size="sm" onClick={handleStartAnother}>
                <RotateCcw className="size-4" aria-hidden="true" />
                <span>Buat pengajuan baru</span>
              </Button>
              <Link
                href="/"
                className="text-foreground-muted hover:text-navy-700 text-xs font-semibold transition-colors"
              >
                Kembali ke Beranda Portal
              </Link>
            </div>
          </CardContent>
        </Card>
      </motion.section>
    );
  }

  // =========================================================================
  // Multi-Step Wizard Form View
  // =========================================================================
  return (
    <div className="space-y-6">
      {/* Step Progress Indicator (Accessible <nav><ol> with aria-current="step") */}
      <nav
        aria-label="Langkah pengisian"
        className="border-border bg-surface rounded-2xl border p-4"
      >
        <ol
          className={cn(
            "grid gap-2.5",
            config.steps.length === 2
              ? "sm:grid-cols-2"
              : config.steps.length === 4
                ? "sm:grid-cols-4"
                : "sm:grid-cols-3",
          )}
        >
          {config.steps.map((s, idx) => {
            const isCurrent = idx === step;
            const isCompleted = idx < step;
            return (
              <li key={s.title} className="min-w-0">
                <button
                  type="button"
                  onClick={() => handleJumpToStep(idx)}
                  aria-current={isCurrent ? "step" : undefined}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition-colors",
                    isCurrent
                      ? "border-navy-700 bg-navy-50/70 text-navy-900"
                      : isCompleted
                        ? "border-border bg-surface hover:bg-surface-subtle text-foreground"
                        : "bg-surface-subtle/50 text-foreground-muted hover:border-border border-transparent",
                  )}
                >
                  <span
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold",
                      isCurrent
                        ? "bg-navy-700 text-white"
                        : isCompleted
                          ? "border border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]"
                          : "border-border bg-surface text-foreground-muted border",
                    )}
                    aria-hidden="true"
                  >
                    {isCompleted ? <Check className="size-3.5" /> : idx + 1}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-[10px] font-semibold tracking-wider uppercase">
                      Langkah {idx + 1}/{config.steps.length}
                    </span>
                    <span className="block truncate text-xs font-bold sm:text-[13px]">
                      {s.title}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {/* Saved Browser Data Bar (F-41: clears profile 30d + drafts 24h + session confirmation 2h) */}
        <div className="border-border mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs">
          <span className="text-foreground-muted inline-flex items-center gap-1.5 font-medium">
            <Save className="text-navy-700 size-3.5" aria-hidden="true" />
            {clearNotice ? (
              <span role="status" className="font-semibold text-[var(--status-success-fg)]">
                {clearNotice}
              </span>
            ) : hasSavedDraft ? (
              "Draft tersimpan (24 jam) · Profil (30 hari)"
            ) : (
              "Draft tersimpan otomatis di browser ini"
            )}
          </span>
          <button
            type="button"
            onClick={handleClearAllSavedData}
            className="text-foreground-muted hover:text-destructive inline-flex items-center gap-1 font-semibold transition-colors"
          >
            <Trash2 className="size-3.5" aria-hidden="true" />
            <span>Hapus data tersimpan</span>
          </button>
        </div>
      </nav>

      {/* Active Step Card */}
      <Card className="shadow-[var(--shadow-card)]">
        <CardHeader className="border-border border-b pb-4">
          <div className="space-y-1">
            <p className="text-navy-700 font-mono text-xs font-semibold tracking-wider uppercase">
              Langkah {step + 1} dari {config.steps.length}
            </p>
            <h2
              ref={stepHeadingRef}
              tabIndex={-1}
              className="font-heading text-navy-900 text-xl font-bold outline-none sm:text-2xl"
            >
              {currentStepConfig.title}
            </h2>
          </div>
        </CardHeader>

        <CardContent className="p-5 sm:p-6">
          <form onSubmit={handleSubmit} noValidate className="space-y-6">
            {/* Hidden anti-spam honeypot field (never visible to humans or assistive tech) */}
            <div className="sr-only" aria-hidden="true">
              <label htmlFor="ebio-hp-website">Biarkan kosong</label>
              <input
                id="ebio-hp-website"
                name="_hp"
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
              />
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step}
                initial={{ opacity: 0, x: 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -8 }}
                transition={{ duration: 0.16, ease: "easeOut" }}
                className="grid gap-5 sm:grid-cols-2"
              >
                {currentStepFields.map((field) => {
                  const isDisabled = field.disabledWhen
                    ? values[field.disabledWhen.field] === field.disabledWhen.equals
                    : false;
                  const errorMsg = fieldErrors[field.name];
                  const inputId = `field-${field.name}`;
                  const hintId = field.hint ? `${inputId}-hint` : undefined;
                  const errorId = errorMsg ? `${inputId}-error` : undefined;
                  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

                  const colClass = field.colSpan === 1 ? "sm:col-span-1" : "sm:col-span-2";

                  // 1. Radio Tiles (<fieldset> + <legend> + native radio inputs)
                  if (field.type === "radio-tiles") {
                    const options = field.dynamicOptionsKey
                      ? (dynamicOptions[field.dynamicOptionsKey] ?? [])
                      : (field.staticOptions ?? []);
                    const selected =
                      typeof values[field.name] === "string" ? values[field.name] : "";

                    return (
                      <fieldset
                        key={field.name}
                        className={cn("min-w-0 space-y-2.5", colClass)}
                        aria-describedby={describedBy}
                      >
                        <legend className="text-foreground text-sm font-semibold">
                          {field.label}
                          {field.required ? (
                            <span className="text-destructive ml-1" aria-hidden="true">
                              *
                            </span>
                          ) : null}
                        </legend>
                        {field.hint ? (
                          <p id={hintId} className="text-foreground-muted text-xs leading-relaxed">
                            {field.hint}
                          </p>
                        ) : null}

                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {options.map((opt, optIdx) => {
                            const checked = selected === opt.value;
                            return (
                              <label
                                key={opt.value}
                                className={cn(
                                  "relative flex min-h-11 min-w-0 cursor-pointer items-center justify-between gap-1.5 rounded-[10px] border px-2.5 py-2.5 text-[13px] font-medium transition-all select-none sm:gap-2 sm:px-3 sm:text-sm",
                                  "has-[:focus-visible]:ring-navy-700 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-offset-1",
                                  checked
                                    ? "border-navy-700 bg-navy-50 text-navy-900 font-semibold shadow-[0_0_0_1px_var(--color-navy-700)]"
                                    : "border-border-strong/70 bg-surface text-foreground hover:border-navy-400 hover:bg-surface-subtle/50",
                                )}
                              >
                                <input
                                  id={optIdx === 0 ? inputId : undefined}
                                  type="radio"
                                  name={field.name}
                                  value={opt.value}
                                  checked={checked}
                                  onChange={() => updateField(field.name, opt.value)}
                                  className="sr-only"
                                />
                                <span className="min-w-0 flex-1 leading-snug break-words">
                                  {opt.label}
                                </span>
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

                        {errorMsg ? (
                          <p
                            id={errorId}
                            role="alert"
                            className="text-destructive flex items-center gap-1.5 text-xs font-medium"
                          >
                            <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>{errorMsg}</span>
                          </p>
                        ) : null}
                      </fieldset>
                    );
                  }

                  // 2. Multi-Select Tiles (ready for Stage 5 MEDFO)
                  if (field.type === "multi-tiles") {
                    const options = field.dynamicOptionsKey
                      ? (dynamicOptions[field.dynamicOptionsKey] ?? [])
                      : (field.staticOptions ?? []);
                    const selectedArr = Array.isArray(values[field.name])
                      ? (values[field.name] as string[])
                      : [];

                    return (
                      <fieldset
                        key={field.name}
                        className={cn("min-w-0 space-y-2.5", colClass)}
                        aria-describedby={describedBy}
                      >
                        <legend className="text-foreground text-sm font-semibold">
                          {field.label}
                          {field.required ? (
                            <span className="text-destructive ml-1" aria-hidden="true">
                              *
                            </span>
                          ) : null}
                        </legend>
                        {field.hint ? (
                          <p id={hintId} className="text-foreground-muted text-xs leading-relaxed">
                            {field.hint}
                          </p>
                        ) : null}
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                          {options.map((opt, optIdx) => {
                            const checked = selectedArr.includes(opt.value);
                            return (
                              <label
                                key={opt.value}
                                className={cn(
                                  "relative flex min-h-11 min-w-0 cursor-pointer items-center justify-between gap-1.5 rounded-[10px] border px-2.5 py-2.5 text-[13px] font-medium transition-all select-none sm:gap-2 sm:px-3 sm:text-sm",
                                  "has-[:focus-visible]:ring-navy-700 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-offset-1",
                                  checked
                                    ? "border-navy-700 bg-navy-50 text-navy-900 font-semibold"
                                    : "border-border-strong/70 bg-surface text-foreground hover:border-navy-400",
                                )}
                              >
                                <input
                                  id={optIdx === 0 ? inputId : undefined}
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const next = e.target.checked
                                      ? [...selectedArr, opt.value]
                                      : selectedArr.filter((v) => v !== opt.value);
                                    updateField(field.name, next);
                                  }}
                                  className="sr-only"
                                />
                                <span className="min-w-0 flex-1 leading-snug break-words">
                                  {opt.label}
                                </span>
                                <span
                                  aria-hidden="true"
                                  className={cn(
                                    "flex size-4 shrink-0 items-center justify-center rounded border",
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
                        {errorMsg ? (
                          <p
                            id={errorId}
                            role="alert"
                            className="text-destructive flex items-center gap-1.5 text-xs font-medium"
                          >
                            <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>{errorMsg}</span>
                          </p>
                        ) : null}
                      </fieldset>
                    );
                  }

                  // 3. Single Checkbox
                  if (field.type === "checkbox") {
                    const checked = Boolean(values[field.name]);
                    return (
                      <div key={field.name} className={cn("min-w-0", colClass)}>
                        <label
                          htmlFor={inputId}
                          className="border-border bg-surface-subtle/50 hover:bg-surface-subtle has-[:focus-visible]:outline-navy-700 has-[:focus-visible]:ring-navy-700 flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 text-sm transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-offset-1 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2"
                        >
                          <input
                            id={inputId}
                            name={field.name}
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              const nextChecked = e.target.checked;
                              const nextMerged = { ...values, [field.name]: nextChecked };
                              setSessionValues(nextMerged);
                              writeExpiringRecord(draftStorageKey, nextMerged);
                              // Clear errors on any fields disabled by this toggle
                              if (nextChecked) {
                                setFieldErrors((prev) => {
                                  const copy = { ...prev };
                                  for (const f of config.fields) {
                                    if (f.disabledWhen?.field === field.name) {
                                      delete copy[f.name];
                                    }
                                  }
                                  return copy;
                                });
                              }
                            }}
                            className="accent-navy-700 mt-0.5 size-4 shrink-0 rounded"
                          />
                          <span className="text-foreground leading-snug font-medium">
                            {field.label}
                          </span>
                        </label>
                      </div>
                    );
                  }

                  // 4. URL List (ready for Stage 5 MEDFO)
                  if (field.type === "url-list") {
                    const items = Array.isArray(values[field.name])
                      ? (values[field.name] as string[])
                      : [];
                    const draftUrl = urlDraftInput[field.name] ?? "";

                    return (
                      <div key={field.name} className={cn("min-w-0 space-y-2", colClass)}>
                        <label
                          htmlFor={inputId}
                          className="text-foreground block text-sm font-semibold"
                        >
                          {field.label}
                          {field.required ? (
                            <span className="text-destructive ml-1" aria-hidden="true">
                              *
                            </span>
                          ) : null}
                        </label>
                        {field.hint ? (
                          <p id={hintId} className="text-foreground-muted text-xs leading-relaxed">
                            {field.hint}
                          </p>
                        ) : null}
                        <div className="flex flex-col gap-2 sm:flex-row">
                          <Input
                            id={inputId}
                            type="url"
                            placeholder={field.placeholder ?? "https://drive.google.com/..."}
                            value={draftUrl}
                            onChange={(e) => {
                              setUrlDraftInput((prev) => ({
                                ...prev,
                                [field.name]: e.target.value,
                              }));
                              if (fieldErrors[field.name]) {
                                setFieldErrors((prev) => {
                                  const copy = { ...prev };
                                  delete copy[field.name];
                                  return copy;
                                });
                              }
                            }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                addUrlItem(field.name, items);
                              }
                            }}
                            aria-describedby={describedBy}
                            aria-invalid={Boolean(errorMsg)}
                          />
                          <Button
                            type="button"
                            variant="outline"
                            className="shrink-0"
                            onClick={() => addUrlItem(field.name, items)}
                          >
                            <Plus className="size-4" aria-hidden="true" />
                            <span>Tambah</span>
                          </Button>
                        </div>
                        {items.length > 0 ? (
                          <ul className="space-y-1.5">
                            {items.map((url, idx) => (
                              <li
                                key={`${url}-${idx}`}
                                className="border-border bg-surface-subtle flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs"
                              >
                                <span className="truncate font-mono">{url}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    updateField(
                                      field.name,
                                      items.filter((_, i) => i !== idx),
                                    )
                                  }
                                  className="text-destructive shrink-0 font-semibold hover:underline"
                                >
                                  Hapus
                                </button>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        {errorMsg ? (
                          <p
                            id={errorId}
                            role="alert"
                            className="text-destructive flex items-center gap-1.5 text-xs font-medium"
                          >
                            <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                            <span>{errorMsg}</span>
                          </p>
                        ) : null}
                      </div>
                    );
                  }

                  // 5. Standard Inputs: text, textarea, tel, nrp, date, time, url
                  const strVal =
                    typeof values[field.name] === "string" ? (values[field.name] as string) : "";
                  const showTightDeadlineWarning =
                    field.type === "date" &&
                    Boolean(field.tightDeadlineWorkingDays) &&
                    Boolean(strVal) &&
                    !errorMsg &&
                    isTightDeadlineWib(strVal, field.tightDeadlineWorkingDays ?? 3);

                  return (
                    <div
                      key={field.name}
                      className={cn(
                        "min-w-0 space-y-1.5 transition-opacity",
                        colClass,
                        isDisabled ? "opacity-55" : "",
                      )}
                    >
                      <label
                        htmlFor={inputId}
                        className="text-foreground block text-sm font-semibold"
                      >
                        {field.label}
                        {field.required && !isDisabled ? (
                          <span className="text-destructive ml-1" aria-hidden="true">
                            *
                          </span>
                        ) : null}
                      </label>

                      {field.hint ? (
                        <p id={hintId} className="text-foreground-muted text-xs leading-relaxed">
                          {field.hint}
                        </p>
                      ) : null}

                      {field.type === "textarea" ? (
                        <Textarea
                          id={inputId}
                          name={field.name}
                          value={strVal}
                          disabled={isDisabled}
                          placeholder={field.placeholder}
                          maxLength={field.maxLength}
                          aria-describedby={describedBy}
                          aria-invalid={Boolean(errorMsg)}
                          onChange={(e) => updateField(field.name, e.target.value)}
                          onBlur={() => validateSingleField(field, values)}
                        />
                      ) : (
                        <Input
                          id={inputId}
                          name={field.name}
                          type={
                            field.type === "nrp"
                              ? "text"
                              : field.type === "tel"
                                ? "tel"
                                : field.type
                          }
                          inputMode={
                            field.type === "nrp"
                              ? "numeric"
                              : field.type === "tel"
                                ? "tel"
                                : undefined
                          }
                          autoComplete={field.autoComplete}
                          min={
                            field.type === "date" && field.dateRule === "not-past"
                              ? todayWib
                              : undefined
                          }
                          value={strVal}
                          disabled={isDisabled}
                          placeholder={field.placeholder}
                          maxLength={field.maxLength}
                          aria-describedby={describedBy}
                          aria-invalid={Boolean(errorMsg)}
                          onChange={(e) => updateField(field.name, e.target.value)}
                          onBlur={() => validateSingleField(field, values)}
                        />
                      )}

                      {showTightDeadlineWarning ? (
                        <div
                          role="status"
                          className="border-gold-400 bg-gold-50 text-foreground flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs leading-relaxed"
                        >
                          <AlertTriangle
                            className="text-gold-800 mt-0.5 size-4 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            {field.tightDeadlineMessage ??
                              `Deadline kurang dari ${field.tightDeadlineWorkingDays} hari kerja.`}
                          </span>
                        </div>
                      ) : null}

                      {errorMsg ? (
                        <p
                          id={errorId}
                          role="alert"
                          className="text-destructive flex items-center gap-1.5 text-xs font-medium"
                        >
                          <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                          <span>{errorMsg}</span>
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </motion.div>
            </AnimatePresence>

            {stepRequestsContactOrNrp ? (
              <p className="text-foreground-muted text-xs">
                Kontak dan NRP hanya dilihat pengurus.{" "}
                <Link href="/privasi" className="text-navy-700 font-semibold hover:underline">
                  Kebijakan Privasi
                </Link>
              </p>
            ) : null}

            {/* Footer Controls */}
            <div className="border-border flex flex-col-reverse gap-2.5 border-t pt-5 sm:flex-row sm:items-center sm:justify-between">
              {step > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="lg"
                  onClick={handlePrevStep}
                  disabled={isSubmitting}
                  className="w-full sm:w-auto"
                >
                  <ArrowLeft className="size-4" aria-hidden="true" />
                  <span>Sebelumnya</span>
                </Button>
              ) : (
                <p className="text-foreground-muted text-xs">
                  Isian bertanda <span className="text-destructive font-semibold">*</span> wajib
                  dilengkapi.
                </p>
              )}

              {!isLastStep ? (
                <Button
                  key="wizard-next-btn"
                  type="button"
                  variant="default"
                  size="lg"
                  onClick={(e) => {
                    e.preventDefault();
                    handleNextStep();
                  }}
                  className="w-full sm:w-auto"
                >
                  <span>Lanjut</span>
                  <ArrowRight className="size-4" aria-hidden="true" />
                </Button>
              ) : (
                <Button
                  key="wizard-submit-btn"
                  type="submit"
                  variant="gold"
                  size="lg"
                  disabled={isSubmitting}
                  aria-busy={isSubmitting}
                  className="w-full sm:w-auto"
                >
                  {isSubmitting ? (
                    <>
                      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
                      <span>Mengirim…</span>
                    </>
                  ) : (
                    <>
                      <Send className="size-4" aria-hidden="true" />
                      <span>{config.submitLabel}</span>
                    </>
                  )}
                </Button>
              )}
            </div>

            {formError ? (
              <div
                ref={formErrorRef}
                tabIndex={-1}
                role="alert"
                aria-live="assertive"
                className="flex scroll-mt-24 scroll-mb-24 items-start gap-2.5 rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3.5 text-sm font-medium text-[var(--status-danger-fg)] outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--status-danger-fg)]"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{formError}</span>
              </div>
            ) : null}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
