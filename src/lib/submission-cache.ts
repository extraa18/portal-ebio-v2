import type { CreateInventoryLoanResult } from "@/modules/inventory/service";
import type { CreateServiceTicketResult } from "@/modules/tickets/service";

export const SUBMISSION_CACHE_SERVICES = ["surat", "desain", "konsul", "inventaris"] as const;
export type SubmissionCacheService = (typeof SUBMISSION_CACHE_SERVICES)[number];

/** 30 minutes TTL for non-PII sessionStorage confirmation summary (D10 / NEW-07). */
export const SUBMISSION_CACHE_TTL_MS = 30 * 60 * 1000;

const CACHE_VERSION = 2;

interface StoredSubmissionEnvelope<T> {
  version: number;
  savedAt: number;
  data: T;
}

const SERVICE_TITLES_ID: Record<string, string> = {
  surat: "PERMINTAAN SURAT",
  desain: "REQUEST DESAIN",
  konsul: "KONSUL DESAIN",
  inventaris: "PEMINJAMAN INVENTARIS",
};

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

function isEnvelopeExpired(savedAt: unknown, now: number): boolean {
  if (typeof savedAt !== "number" || !Number.isFinite(savedAt)) return true;
  if (now - savedAt > SUBMISSION_CACHE_TTL_MS) return true;
  if (savedAt - now > 60_000) return true;
  return false;
}

function extractCpWhatsappDigits(waUrl: string, hasCpNumber: boolean): string {
  if (!hasCpNumber) return "";
  const match = /^https:\/\/wa\.me\/(\d{10,16})(?:\?|$)/i.exec(waUrl.trim());
  return match?.[1] ?? "";
}

function buildMinimalNonPiiWaUrl(cpWhatsappDigits: string, shortMessage: string): string {
  const base =
    cpWhatsappDigits.length >= 10 ? `https://wa.me/${cpWhatsappDigits}` : "https://wa.me/";
  return `${base}?text=${encodeURIComponent(shortMessage)}`;
}

/**
 * Strips all requester PII (name, NRP, phone, Drive links, Ketupel, fullMessage) so `sessionStorage`
 * stores strictly ticket code, tracking link, CP WA number, and a non-PII short WhatsApp message (D10 / NEW-07).
 */
export function toMinimalServiceTicketCache(
  input: CreateServiceTicketResult,
): CreateServiceTicketResult {
  const cpDigits = extractCpWhatsappDigits(input.whatsapp.waUrl, input.whatsapp.hasCpNumber);
  const serviceTitle =
    SERVICE_TITLES_ID[input.ticket.service] ?? input.ticket.service.toUpperCase();
  const shortMessage = [
    `Halo ${input.cpName}, saya baru mengirim pengajuan baru:`,
    "",
    `*[${input.ticket.code}] ${serviceTitle}*`,
    ...(input.ticket.department ? [`• *Departemen:* ${input.ticket.department}`] : []),
    `• *Kegiatan:* ${input.ticket.title}`,
    ...(input.ticket.dueDate ? [`• *Batas Tanggal:* ${input.ticket.dueDate}`] : []),
    "",
    `*Lacak status:* ${input.trackingUrl}`,
  ].join("\n");

  const shortWaUrl = buildMinimalNonPiiWaUrl(cpDigits, shortMessage);

  return {
    ticket: {
      id: input.ticket.id,
      code: input.ticket.code,
      service: input.ticket.service,
      status: input.ticket.status,
      title: input.ticket.title,
      department: input.ticket.department,
      dueDate: input.ticket.dueDate,
      createdAt: input.ticket.createdAt,
    },
    publicTrackingCode: input.publicTrackingCode,
    trackingPath: input.trackingPath,
    trackingUrl: input.trackingUrl,
    cpName: input.cpName,
    whatsapp: {
      waUrl: shortWaUrl,
      waMessage: shortMessage,
      fullMessage: shortMessage,
      wasCompacted: true,
      hasCpNumber: cpDigits.length >= 10,
    },
  };
}

/**
 * Strips all borrower PII (name, phone, loan notes, fullMessage) before persisting inventory
 * confirmation into `sessionStorage` (D10 / NEW-07).
 */
export function toMinimalInventoryLoanCache(
  input: CreateInventoryLoanResult,
): CreateInventoryLoanResult {
  const cpDigits = extractCpWhatsappDigits(input.whatsapp.waUrl, input.whatsapp.hasCpNumber);
  const itemLine = input.ticket.items.map((i) => `${i.itemName} (${i.qty}x)`).join(", ");
  const shortMessage = [
    `Halo ${input.cpName}, saya baru mengajukan peminjaman barang:`,
    "",
    `*[${input.ticket.code}] PEMINJAMAN INVENTARIS*`,
    `• *Departemen:* ${input.ticket.department}`,
    `• *Keperluan:* ${input.ticket.purpose}`,
    `• *Jadwal:* ${input.ticket.borrowDate} s/d ${input.ticket.dueDate}`,
    ...(itemLine ? [`• *Barang:* ${itemLine}`] : []),
    "",
    `*Lacak status:* ${input.trackingUrl}`,
  ].join("\n");

  const shortWaUrl = buildMinimalNonPiiWaUrl(cpDigits, shortMessage);

  return {
    loanId: input.loanId,
    ticket: {
      id: input.ticket.id,
      code: input.ticket.code,
      status: input.ticket.status,
      loanStatus: input.ticket.loanStatus,
      purpose: input.ticket.purpose,
      department: input.ticket.department,
      borrowDate: input.ticket.borrowDate,
      dueDate: input.ticket.dueDate,
      items: input.ticket.items.map((i) => ({
        itemId: i.itemId,
        itemName: i.itemName,
        qty: i.qty,
      })),
    },
    publicTrackingCode: input.publicTrackingCode,
    trackingPath: input.trackingPath,
    trackingUrl: input.trackingUrl,
    cpName: input.cpName,
    whatsapp: {
      waUrl: shortWaUrl,
      waMessage: shortMessage,
      fullMessage: shortMessage,
      wasCompacted: true,
      hasCpNumber: cpDigits.length >= 10,
    },
  };
}

export function readRawSubmissionCache(
  service: SubmissionCacheService,
  storageOverride?: Storage,
  now: number = Date.now(),
): string {
  const storage = resolveSessionStorage(storageOverride);
  if (!storage) return "";
  const key = getSubmissionCacheKey(service);
  try {
    const raw = storage.getItem(key) ?? "";
    if (!raw) return "";
    const parsed = JSON.parse(raw) as Partial<StoredSubmissionEnvelope<unknown>>;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.version !== CACHE_VERSION ||
      isEnvelopeExpired(parsed.savedAt, now)
    ) {
      storage.removeItem(key);
      return "";
    }
    return raw;
  } catch {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore cleanup errors
    }
    return "";
  }
}

export function saveLastSubmission<T>(
  service: SubmissionCacheService,
  data: T,
  storageOverride?: Storage,
  now: number = Date.now(),
): void {
  const storage = resolveSessionStorage(storageOverride);
  if (!storage) return;
  try {
    let minimalData: unknown = data;
    if (service === "inventaris" && isValidInventoryLoanResult(data)) {
      minimalData = toMinimalInventoryLoanCache(data);
    } else if (isValidServiceTicketResult(data)) {
      minimalData = toMinimalServiceTicketCache(data);
    }

    const envelope: StoredSubmissionEnvelope<unknown> = {
      version: CACHE_VERSION,
      savedAt: now,
      data: minimalData,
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

export function clearAllLastSubmissions(storageOverride?: Storage): void {
  const storage = resolveSessionStorage(storageOverride);
  if (!storage) return;
  try {
    for (const service of SUBMISSION_CACHE_SERVICES) {
      storage.removeItem(getSubmissionCacheKey(service));
    }
    notifySubmissionCacheChange();
  } catch {
    // Ignore storage errors
  }
}

export function parseSubmissionCache<T>(
  raw: string,
  validator: (value: unknown) => value is T,
  now: number = Date.now(),
): T | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const envelope = parsed as Partial<StoredSubmissionEnvelope<unknown>>;
    if (envelope.version !== CACHE_VERSION) return null;
    if (isEnvelopeExpired(envelope.savedAt, now)) return null;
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
