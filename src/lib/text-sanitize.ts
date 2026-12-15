import { z } from "zod";

// Unicode directional override / isolate / mark characters abused for spoofing file names or text (F-31)
const BIDI_CONTROL_CHARS_RE = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

// ASCII C0 control chars (incl. NUL \u0000), DEL (\u007F), and C1 control chars (\u0080-\u009F)
const FORBIDDEN_SINGLE_LINE_CONTROL_RE = /[\u0000-\u001F\u007F-\u009F]/;

// Multiline fields allow TAB (\u0009), LF (\u000A), and CR (\u000D) while rejecting NUL and all other controls
const FORBIDDEN_MULTILINE_CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/;

export const CONTROL_CHAR_ERROR_MESSAGE =
  "Teks mengandung karakter kontrol yang tidak valid atau tidak diizinkan.";

/**
 * Removes Unicode bidirectional override/isolate control characters (e.g. U+202E RLO).
 */
export function stripBidiControls(value: string): string {
  return value.replace(BIDI_CONTROL_CHARS_RE, "");
}

/**
 * Returns true if `value` contains NUL bytes or disallowed ASCII/C1 control characters.
 */
export function hasForbiddenControlChars(
  value: string,
  options?: { multiline?: boolean },
): boolean {
  const pattern = options?.multiline
    ? FORBIDDEN_MULTILINE_CONTROL_RE
    : FORBIDDEN_SINGLE_LINE_CONTROL_RE;
  return pattern.test(value);
}

/**
 * Validates that a user text string contains no forbidden control characters and strips BiDi overrides.
 */
export function sanitizeUserText(
  value: string,
  options?: { multiline?: boolean },
): { ok: true; value: string } | { ok: false; message: string } {
  if (hasForbiddenControlChars(value, options)) {
    return { ok: false, message: CONTROL_CHAR_ERROR_MESSAGE };
  }
  return { ok: true, value: stripBidiControls(value).trim() };
}

/**
 * Wraps a Zod string schema so raw input is rejected on NUL/control characters,
 * stripped of Unicode BiDi overrides, trimmed, and then validated by `innerSchema`.
 */
export function safeZodText(innerSchema: z.ZodString, options?: { multiline?: boolean }) {
  return z
    .string()
    .refine((val) => !hasForbiddenControlChars(val, options), CONTROL_CHAR_ERROR_MESSAGE)
    .transform((val) => stripBidiControls(val).trim())
    .pipe(innerSchema);
}

/**
 * Returns `true` whenever a honeypot field (`_hp`) is supplied with ANY value
 * other than `undefined` or an empty string `""` (rejects numbers, booleans,
 * arrays, objects, `null`, and whitespace/non-empty strings — NEW-11).
 */
export function isHoneypotTriggered(value: unknown): boolean {
  return value !== undefined && value !== "";
}

/**
 * FormData variant of `isHoneypotTriggered`: allows omitting `_hp` or supplying a single `""`,
 * and rejects non-empty/whitespace strings, `File` entries, or duplicate `_hp` fields.
 */
export function isFormDataHoneypotTriggered(formData: FormData, key = "_hp"): boolean {
  if (!formData.has(key)) return false;
  const entries = formData.getAll(key);
  if (entries.length !== 1) return true;
  return isHoneypotTriggered(entries[0]);
}

/**
 * Truncates a string to at most `maxLength` UTF-16 code units without ever splitting
 * a UTF-16 surrogate pair (e.g. 4-byte emoji like 🎉 = `\uD83C\uDF89` — NEW-11).
 */
export function truncateSurrogateSafe(input: string, maxLength: number, suffix = "…"): string {
  if (maxLength <= 0) return "";
  if (input.length <= maxLength) return input;

  const budget = Math.max(0, maxLength - suffix.length);
  if (budget === 0) {
    return suffix.slice(0, maxLength);
  }

  let end = budget;
  const lastCodeUnit = input.charCodeAt(end - 1);
  if (lastCodeUnit >= 0xd800 && lastCodeUnit <= 0xdbff) {
    end -= 1;
  }

  const sliced = suffix ? input.slice(0, end).trimEnd() : input.slice(0, end);
  return `${sliced}${suffix}`;
}
