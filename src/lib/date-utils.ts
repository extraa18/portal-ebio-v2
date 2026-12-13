const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Validates that `dateStr` is both formatted as `YYYY-MM-DD` and represents a real
 * Gregorian calendar date (rejects e.g. `2026-99-99`, `2026-02-29`, `2026-04-31`).
 */
export function isValidCalendarDate(dateStr: string): boolean {
  if (!ISO_DATE_RE.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Decodes a URI component safely without throwing `URIError` on malformed percent-encoding
 * such as `%E0%A4%A` (F-30).
 */
export function safeDecodeURIComponent(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}
