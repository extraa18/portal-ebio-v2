import type { CreateInventoryLoanResult } from "@/modules/inventory/service";
import type { CreateServiceTicketResult } from "@/modules/tickets/service";

export type SubmissionCacheService = "surat" | "desain" | "konsul" | "inventaris";

const CACHE_VERSION = 1;

interface StoredSubmissionEnvelope<T> {
  version: number;
  savedAt: number;
  data: T;
}

const listeners = new Set<() => void>();

export function getSubmissionCacheKey(service: SubmissionCacheService): string {
  return `ebio_last_submission_${service}_v1`;
}

export function subscribeSubmissionCache(callback: () => void): () => void {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

function notifySubmissionCacheChange() {
  for (const listener of listeners) {
    listener();
  }
}

function resolveSessionStorage(override?: Storage): Storage | null {
  if (override) return override;
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function readRawSubmissionCache(
  service: SubmissionCacheService,
  storageOverride?: Storage,
): string {
  const storage = resolveSessionStorage(storageOverride);
  if (!storage) return "";
  try {
    return storage.getItem(getSubmissionCacheKey(service)) ?? "";
  } catch {
    return "";
  }
}

export function saveLastSubmission<T>(
  service: SubmissionCacheService,
  data: T,
  storageOverride?: Storage,
): void {
  const storage = resolveSessionStorage(storageOverride);
  if (!storage) return;
  try {
    const envelope: StoredSubmissionEnvelope<T> = {
      version: CACHE_VERSION,
      savedAt: Date.now(),
      data,
    };
    storage.setItem(getSubmissionCacheKey(service), JSON.stringify(envelope));
    notifySubmissionCacheChange();
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function clearLastSubmission(
  service: SubmissionCacheService,
  storageOverride?: Storage,
): void {
  const storage = resolveSessionStorage(storageOverride);
  if (!storage) return;
  try {
    storage.removeItem(getSubmissionCacheKey(service));
    notifySubmissionCacheChange();
  } catch {
    // Ignore storage errors
  }
}

export function parseSubmissionCache<T>(
  raw: string,
  validator: (value: unknown) => value is T,
): T | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const envelope = parsed as Partial<StoredSubmissionEnvelope<unknown>>;
    if (envelope.version !== CACHE_VERSION) return null;
    if (!validator(envelope.data)) return null;
    return envelope.data;
  } catch {
    return null;
  }
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isValidWhatsappPayload(value: unknown): boolean {
  if (!isObjectRecord(value)) return false;
  return (
    typeof value.fullMessage === "string" &&
    typeof value.waMessage === "string" &&
    typeof value.waUrl === "string" &&
    typeof value.wasCompacted === "boolean" &&
    typeof value.hasCpNumber === "boolean"
  );
}

export function isValidServiceTicketResult(value: unknown): value is CreateServiceTicketResult {
  if (!isObjectRecord(value)) return false;
  if (
    typeof value.publicTrackingCode !== "string" ||
    typeof value.trackingPath !== "string" ||
    typeof value.cpName !== "string"
  ) {
    return false;
  }
  if (!isValidWhatsappPayload(value.whatsapp)) return false;
  if (!isObjectRecord(value.ticket)) return false;
  const ticket = value.ticket;
  return (
    typeof ticket.code === "string" &&
    ticket.code.length > 0 &&
    typeof ticket.service === "string" &&
    typeof ticket.title === "string"
  );
}

export function isValidInventoryLoanResult(value: unknown): value is CreateInventoryLoanResult {
  if (!isObjectRecord(value)) return false;
  if (
    typeof value.publicTrackingCode !== "string" ||
    typeof value.trackingPath !== "string" ||
    typeof value.cpName !== "string"
  ) {
    return false;
  }
  if (!isValidWhatsappPayload(value.whatsapp)) return false;
  if (!isObjectRecord(value.ticket)) return false;
  const ticket = value.ticket;
  return (
    typeof ticket.code === "string" &&
    ticket.code.length > 0 &&
    typeof ticket.purpose === "string" &&
    typeof ticket.borrowDate === "string" &&
    typeof ticket.dueDate === "string"
  );
}
