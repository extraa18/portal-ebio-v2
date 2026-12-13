import { z } from "zod";
import { hasForbiddenControlChars, stripBidiControls } from "@/lib/text-sanitize";
import type { DynamicOptionsMap, FormFieldConfig, ServiceFormConfig } from "./types";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_24H_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Returns today's calendar date (YYYY-MM-DD) in WIB (Asia/Jakarta).
 */
export function getTodayWibDateString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function parseUtcDateOnly(dateStr: string): Date | null {
  if (!ISO_DATE_RE.test(dateStr)) return null;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt;
}

const MS_PER_DAY = 86_400_000;
export const MAX_FUTURE_DATE_DAYS = 730;

/**
 * Counts Mon-Fri working days from `fromDateStr` (exclusive) up to `toDateStr` (inclusive)
 * using O(1) closed-form calendar math (no day-by-day loop, F-29).
 * Returns negative count if `toDateStr` is earlier than `fromDateStr`, or 0 if same day.
 */
export function countWorkingDaysBetween(fromDateStr: string, toDateStr: string): number {
  const start = parseUtcDateOnly(fromDateStr);
  const end = parseUtcDateOnly(toDateStr);
  if (!start || !end) return 0;

  const totalDays = Math.round((end.getTime() - start.getTime()) / MS_PER_DAY);
  if (totalDays === 0) return 0;

  const sign = totalDays > 0 ? 1 : -1;
  const absDays = Math.abs(totalDays);
  const fullWeeks = Math.floor(absDays / 7);
  const remainder = absDays % 7;

  let workingDays = fullWeeks * 5;
  const startDay = start.getUTCDay();

  for (let offset = 1; offset <= remainder; offset++) {
    const day = (((startDay + sign * offset) % 7) + 7) % 7;
    if (day !== 0 && day !== 6) {
      workingDays += 1;
    }
  }

  return sign * workingDays;
}

export function isDateTooFarInFutureWib(
  dateStr: string,
  maxDays: number = MAX_FUTURE_DATE_DAYS,
  now: Date = new Date(),
): boolean {
  const target = parseUtcDateOnly(dateStr);
  const today = parseUtcDateOnly(getTodayWibDateString(now));
  if (!target || !today) return false;
  const diffDays = Math.round((target.getTime() - today.getTime()) / MS_PER_DAY);
  return diffDays > maxDays;
}

export function isDateInPastWib(dateStr: string, now: Date = new Date()): boolean {
  if (!parseUtcDateOnly(dateStr)) return false;
  return dateStr < getTodayWibDateString(now);
}

export function isTightDeadlineWib(
  dateStr: string,
  minWorkingDays: number,
  now: Date = new Date(),
): boolean {
  if (!parseUtcDateOnly(dateStr)) return false;
  const today = getTodayWibDateString(now);
  if (dateStr < today) return false;
  const diff = countWorkingDaysBetween(today, dateStr);
  return diff < minWorkingDays;
}

/**
 * Normalizes an Indonesian mobile/WhatsApp phone number into clean international digits `628...`.
 */
export function normalizeIndonesianPhone(
  raw: string,
): { valid: true; normalized: string } | { valid: false; message: string } {
  const digits = raw.replace(/[\s\-().+]/g, "");
  if (!digits) {
    return { valid: false, message: "Nomor WhatsApp wajib diisi." };
  }
  if (!/^\d+$/.test(digits)) {
    return {
      valid: false,
      message: "Nomor WhatsApp hanya boleh berisi angka (contoh: 081234567890).",
    };
  }

  let normalized = digits;
  if (normalized.startsWith("08")) {
    normalized = `62${normalized.slice(1)}`;
  } else if (normalized.startsWith("8")) {
    normalized = `62${normalized}`;
  }

  if (!normalized.startsWith("628")) {
    return {
      valid: false,
      message: "Gunakan nomor HP Indonesia yang diawali 08 atau 628.",
    };
  }

  if (normalized.length < 11 || normalized.length > 15) {
    return {
      valid: false,
      message: "Panjang nomor WhatsApp tidak valid (umumnya 10–13 digit setelah awalan 0).",
    };
  }

  return { valid: true, normalized };
}

/**
 * Validates PENS student NRP (8-12 numeric digits; preserves leading zeros).
 */
export function validateNrp(
  raw: string,
): { valid: true; normalized: string } | { valid: false; message: string } {
  const cleaned = raw.replace(/\s+/g, "").trim();
  if (!cleaned) {
    return { valid: false, message: "NRP wajib diisi." };
  }
  if (!/^\d{8,12}$/.test(cleaned)) {
    return {
      valid: false,
      message: "NRP harus terdiri dari 8–12 digit angka tanpa huruf (contoh: 2122600001).",
    };
  }
  return { valid: true, normalized: cleaned };
}

function isFieldDisabled(field: FormFieldConfig, values: Record<string, unknown>): boolean {
  if (!field.disabledWhen) return false;
  return values[field.disabledWhen.field] === field.disabledWhen.equals;
}

export interface FormValidationWarning {
  field: string;
  message: string;
}

export type FormValidationOutcome =
  | { ok: true; data: Record<string, unknown>; warnings: FormValidationWarning[] }
  | { ok: false; fieldErrors: Record<string, string>; message: string };

/**
 * Dynamically validates form input on both client and server directly from a `ServiceFormConfig`
 * using Zod primitives plus smart domain checks (WA phone, NRP, date rules, dynamic settings).
 */
export function validateFormSubmission(
  config: ServiceFormConfig,
  rawInput: Record<string, unknown>,
  dynamicOptions: DynamicOptionsMap = {},
  options?: { step?: number; now?: Date },
): FormValidationOutcome {
  const now = options?.now ?? new Date();
  const targetFields =
    typeof options?.step === "number"
      ? config.fields.filter((f) => f.step === options.step)
      : config.fields;

  const fieldErrors: Record<string, string> = {};
  const warnings: FormValidationWarning[] = [];
  const sanitized: Record<string, unknown> = {};

  for (const field of targetFields) {
    const disabled = isFieldDisabled(field, rawInput);
    const rawValue = rawInput[field.name];

    if (field.type === "checkbox") {
      sanitized[field.name] = Boolean(rawValue);
      continue;
    }

    if (disabled) {
      sanitized[field.name] = "";
      continue;
    }

    if (field.type === "multi-tiles" || field.type === "url-list") {
      const rawItems = Array.isArray(rawValue) ? rawValue.map((v) => String(v)) : [];
      if (rawItems.some((item) => hasForbiddenControlChars(item))) {
        fieldErrors[field.name] = `${field.label} mengandung karakter kontrol yang tidak valid.`;
        continue;
      }
      const rawArr = rawItems.map((v) => stripBidiControls(v).trim()).filter(Boolean);
      const arr = [...new Set(rawArr)];

      if (field.required && arr.length === 0) {
        fieldErrors[field.name] =
          field.type === "url-list"
            ? `${field.label} wajib diisi minimal satu tautan.`
            : `${field.label} wajib dipilih minimal satu.`;
        continue;
      }

      if (field.type === "multi-tiles") {
        const allowedOptions = field.dynamicOptionsKey
          ? (dynamicOptions[field.dynamicOptionsKey] ?? [])
          : (field.staticOptions ?? []);
        const activeSet = new Set(
          allowedOptions.filter((o) => o.active !== false).map((o) => o.value),
        );
        if (activeSet.size > 0 && arr.some((item) => !activeSet.has(item))) {
          fieldErrors[field.name] = `Pilihan ${field.label.toLowerCase()} tidak valid.`;
          continue;
        }
        sanitized[field.name] = arr;
        continue;
      }

      if (field.type === "url-list") {
        if (arr.length > 10) {
          fieldErrors[field.name] = "Maksimal 10 tautan referensi per pengajuan.";
          continue;
        }
        const normalizedUrls: string[] = [];
        let invalidUrl = false;
        for (const item of arr) {
          if (item.length > 500) {
            invalidUrl = true;
            break;
          }
          try {
            const parsed = new URL(item);
            if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
              invalidUrl = true;
            } else {
              normalizedUrls.push(parsed.toString());
            }
          } catch {
            invalidUrl = true;
          }
        }
        if (invalidUrl) {
          fieldErrors[field.name] =
            "Semua tautan referensi harus valid dan diawali https:// atau http://.";
          continue;
        }
        sanitized[field.name] = normalizedUrls;
        continue;
      }
    }

    const rawStrValue = typeof rawValue === "string" ? rawValue : "";
    const isMultiline = field.type === "textarea";
    if (rawStrValue && hasForbiddenControlChars(rawStrValue, { multiline: isMultiline })) {
      fieldErrors[field.name] = `${field.label} mengandung karakter kontrol yang tidak valid.`;
      continue;
    }

    const strValue = stripBidiControls(rawStrValue).trim();

    if (!strValue) {
      if (field.required) {
        fieldErrors[field.name] = `${field.label} wajib diisi.`;
      } else {
        sanitized[field.name] = "";
      }
      continue;
    }

    // Length checks via Zod
    const baseStringSchema = z
      .string()
      .min(field.minLength ?? 1)
      .max(field.maxLength ?? 1000);
    const lengthCheck = baseStringSchema.safeParse(strValue);
    if (!lengthCheck.success) {
      fieldErrors[field.name] =
        strValue.length > (field.maxLength ?? 1000)
          ? `${field.label} maksimal ${field.maxLength ?? 1000} karakter.`
          : `${field.label} terlalu pendek.`;
      continue;
    }

    if (field.type === "radio-tiles") {
      const allowedOptions = field.dynamicOptionsKey
        ? (dynamicOptions[field.dynamicOptionsKey] ?? [])
        : (field.staticOptions ?? []);
      const activeValues = allowedOptions.filter((o) => o.active !== false).map((o) => o.value);

      if (activeValues.length > 0 && !activeValues.includes(strValue)) {
        fieldErrors[field.name] = `Pilihan ${field.label.toLowerCase()} tidak valid.`;
        continue;
      }
      sanitized[field.name] = strValue;
      continue;
    }

    if (field.type === "tel") {
      const phone = normalizeIndonesianPhone(strValue);
      if (!phone.valid) {
        fieldErrors[field.name] = phone.message;
        continue;
      }
      sanitized[field.name] = phone.normalized;
      continue;
    }

    if (field.type === "nrp") {
      const nrp = validateNrp(strValue);
      if (!nrp.valid) {
        fieldErrors[field.name] = nrp.message;
        continue;
      }
      sanitized[field.name] = nrp.normalized;
      continue;
    }

    if (field.type === "url") {
      try {
        const parsed = new URL(strValue);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          fieldErrors[field.name] = "Tautan harus diawali https:// atau http://.";
          continue;
        }
        sanitized[field.name] = parsed.toString();
      } catch {
        fieldErrors[field.name] = "Format tautan belum valid. Sertakan awalan https://.";
      }
      continue;
    }

    if (field.type === "date") {
      if (!parseUtcDateOnly(strValue)) {
        fieldErrors[field.name] = "Format tanggal tidak valid.";
        continue;
      }
      if (field.dateRule === "not-past" && isDateInPastWib(strValue, now)) {
        fieldErrors[field.name] = `${field.label} tidak boleh di masa lalu.`;
        continue;
      }
      if (isDateTooFarInFutureWib(strValue, MAX_FUTURE_DATE_DAYS, now)) {
        fieldErrors[field.name] = `${field.label} maksimal 2 tahun ke depan.`;
        continue;
      }
      if (
        field.tightDeadlineWorkingDays &&
        isTightDeadlineWib(strValue, field.tightDeadlineWorkingDays, now)
      ) {
        warnings.push({
          field: field.name,
          message:
            field.tightDeadlineMessage ??
            `${field.label} kurang dari ${field.tightDeadlineWorkingDays} hari kerja.`,
        });
      }
      sanitized[field.name] = strValue;
      continue;
    }

    if (field.type === "time") {
      if (!TIME_24H_RE.test(strValue)) {
        fieldErrors[field.name] = "Format jam tidak valid (gunakan format JJ:MM, misal 08:30).";
        continue;
      }
      sanitized[field.name] = strValue;
      continue;
    }

    sanitized[field.name] = strValue;
  }

  // Cross-field check: if both jamMulai & jamSelesai are provided on the same step, ensure order
  const hasMulai = typeof sanitized.jamMulai === "string" && sanitized.jamMulai.length > 0;
  const hasSelesai = typeof sanitized.jamSelesai === "string" && sanitized.jamSelesai.length > 0;
  if (
    hasMulai &&
    hasSelesai &&
    sanitized.jamMulai !== "00:00" &&
    sanitized.jamSelesai !== "00:00" &&
    String(sanitized.jamSelesai) < String(sanitized.jamMulai)
  ) {
    fieldErrors.jamSelesai = "Jam selesai tidak boleh lebih awal dari jam mulai.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    const firstMsg = Object.values(fieldErrors)[0] ?? "Periksa kembali isian yang belum valid.";
    return { ok: false, fieldErrors, message: firstMsg };
  }

  return { ok: true, data: sanitized, warnings };
}

/**
 * Returns the explicit list of PII field keys inside `tickets.payload` for a service config.
 * Consumed by Stage 7's 6-month retention anonymization cron (DEC-009).
 */
export function getPiiFieldNames(config: ServiceFormConfig): string[] {
  return config.fields.filter((f) => f.isPii).map((f) => f.name);
}

/**
 * Extracts only explicitly whitelisted non-PII fields for public display on `/lacak/[code]`.
 */
export function extractPublicSummaryFields(
  config: ServiceFormConfig,
  payload: Record<string, unknown>,
): Array<{ label: string; value: string }> {
  const items: Array<{ label: string; value: string }> = [];

  for (const field of config.fields) {
    if (!field.publicSummary || field.isPii) continue;
    const val = payload[field.name];
    if (typeof val === "string" && val.trim()) {
      items.push({ label: field.messageLabel ?? field.label, value: val.trim() });
    } else if (Array.isArray(val)) {
      const joined = val
        .map((v) => String(v).trim())
        .filter(Boolean)
        .join(", ");
      if (joined) {
        items.push({ label: field.messageLabel ?? field.label, value: joined });
      }
    }
  }

  return items;
}
