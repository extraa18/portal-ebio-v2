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
