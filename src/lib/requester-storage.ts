import { clearAllLastSubmissions } from "./submission-cache";

export const PROFILE_STORAGE_KEY = "ebio_requester_profile_v1";

/** 30 days TTL for remembered requester profile in localStorage (F-41). */
export const PROFILE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** 24 hours TTL for in-progress form drafts in localStorage (F-41). */
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

export const DRAFT_SERVICES = ["surat", "desain", "konsul"] as const;
export type DraftService = (typeof DRAFT_SERVICES)[number];

const STORAGE_ENVELOPE_VERSION = 1;

interface ExpiringRecordEnvelope {
  version: number;
  savedAt: number;
  data: Record<string, unknown>;
}

const listeners = new Set<() => void>();

export function getDraftStorageKey(service: string): string {
  return `ebio_draft_${service}_v1`;
}

export function subscribeRequesterStorage(callback: () => void): () => void {
  listeners.add(callback);
  const onStorage = () => callback();
  if (typeof window !== "undefined") {
    window.addEventListener("storage", onStorage);
  }
  return () => {
    listeners.delete(callback);
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", onStorage);
    }
  };
}

function notifyRequesterStorageChange() {
  for (const listener of listeners) {
    listener();
  }
}

function resolveLocalStorage(override?: Storage): Storage | null {
  if (override) return override;
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isRecordObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function isTimestampValid(savedAt: unknown, ttlMs: number, now: number): boolean {
  if (typeof savedAt !== "number" || !Number.isFinite(savedAt)) return false;
  if (now - savedAt > ttlMs) return false;
  if (savedAt - now > 60_000) return false;
  return true;
}

export function parseExpiringRecord(
  raw: string,
  ttlMs: number,
  now: number = Date.now(),
): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!isRecordObject(parsed)) return {};
    if (parsed.version !== STORAGE_ENVELOPE_VERSION) return {};
    if (!isTimestampValid(parsed.savedAt, ttlMs, now)) return {};
    if (!isRecordObject(parsed.data)) return {};
    return parsed.data;
  } catch {
    return {};
  }
}

export function readRawExpiringStorage(
  key: string,
  ttlMs: number,
  storageOverride?: Storage,
  now: number = Date.now(),
): string {
  const storage = resolveLocalStorage(storageOverride);
  if (!storage) return "";
  try {
    const raw = storage.getItem(key) ?? "";
    if (!raw) return "";
    const parsed = JSON.parse(raw) as unknown;
    if (
      !isRecordObject(parsed) ||
      parsed.version !== STORAGE_ENVELOPE_VERSION ||
      !isTimestampValid(parsed.savedAt, ttlMs, now) ||
      !isRecordObject(parsed.data)
    ) {
      storage.removeItem(key);
      return "";
    }
    return raw;
  } catch {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore storage cleanup errors
    }
    return "";
  }
}

export function readExpiringRecord(
  key: string,
  ttlMs: number,
  storageOverride?: Storage,
  now: number = Date.now(),
): Record<string, unknown> {
  const raw = readRawExpiringStorage(key, ttlMs, storageOverride, now);
  return parseExpiringRecord(raw, ttlMs, now);
}

export function writeExpiringRecord(
  key: string,
  data: Record<string, unknown>,
  storageOverride?: Storage,
  now: number = Date.now(),
): void {
  const storage = resolveLocalStorage(storageOverride);
  if (!storage) return;
  try {
    const envelope: ExpiringRecordEnvelope = {
      version: STORAGE_ENVELOPE_VERSION,
      savedAt: now,
      data,
    };
    storage.setItem(key, JSON.stringify(envelope));
    notifyRequesterStorageChange();
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function removeExpiringRecord(key: string, storageOverride?: Storage): void {
  const storage = resolveLocalStorage(storageOverride);
  if (!storage) return;
  try {
    storage.removeItem(key);
    notifyRequesterStorageChange();
  } catch {
    // Ignore storage errors
  }
}

/**
 * Clears all three browser-persisted requester artifacts at once (F-41):
 * 1. Remembered requester profile (`ebio_requester_profile_v1`)
 * 2. All in-progress service form drafts (`ebio_draft_*_v1`)
 * 3. All sessionStorage confirmation caches (`ebio_last_submission_*_v1`, F-24)
 */
export function clearAllSavedFormData(overrides?: {
  localStorage?: Storage;
  sessionStorage?: Storage;
}): void {
  const ls = resolveLocalStorage(overrides?.localStorage);
  if (ls) {
    try {
      ls.removeItem(PROFILE_STORAGE_KEY);
      for (const svc of DRAFT_SERVICES) {
        ls.removeItem(getDraftStorageKey(svc));
      }
    } catch {
      // Ignore storage errors
    }
  }
  clearAllLastSubmissions(overrides?.sessionStorage);
  notifyRequesterStorageChange();
}
