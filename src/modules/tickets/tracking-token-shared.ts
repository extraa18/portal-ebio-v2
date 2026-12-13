/**
 * Browser-safe tracking slug helpers shared between server modules and client UI components.
 * Keep zero Node.js built-in imports in this file.
 */

export const PUBLIC_TOKEN_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const PUBLIC_TOKEN_LENGTH = 8;

const PUBLIC_TOKEN_RE = /^[abcdefghjkmnpqrstuvwxyz23456789]{8}$/;
const FULL_TRACKING_SLUG_RE =
  /^(SRT|DSN|KSL|INV)-(\d{4,6})-([abcdefghjkmnpqrstuvwxyz23456789]{8})$/i;

export function isValidPublicTrackingToken(value: string): boolean {
  return PUBLIC_TOKEN_RE.test(value);
}

export function formatPublicTrackingCode(code: string, publicToken: string): string {
  return `${code.trim().toUpperCase()}-${publicToken.trim().toLowerCase()}`;
}

export function buildPublicTrackingPath(code: string, publicToken: string): string {
  return `/lacak/${formatPublicTrackingCode(code, publicToken)}`;
}

export interface ParsedPublicTrackingSlug {
  code: string;
  token: string;
  fullSlug: string;
}

/**
 * Strictly parses a full tokenized tracking slug (`SRT-0142-k7m2x9q4`, case-insensitive).
 * Rejects bare short codes (`SRT-0142`), ambiguous characters, control characters, or extra segments.
 */
export function parsePublicTrackingSlug(raw: string): ParsedPublicTrackingSlug | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const match = FULL_TRACKING_SLUG_RE.exec(trimmed);
  if (!match) return null;

  const prefix = match[1]!.toUpperCase();
  const digits = match[2]!;
  const token = match[3]!.toLowerCase();
  const code = `${prefix}-${digits}`;

  return {
    code,
    token,
    fullSlug: `${code}-${token}`,
  };
}

/**
 * Extracts a canonical full tokenized tracking slug from either a bare code
 * (`SRT-0142-k7m2x9q4`) or a pasted full/relative `/lacak/...` URL.
 */
export function extractTrackingSlugFromUserInput(raw: string): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const direct = parsePublicTrackingSlug(trimmed);
  if (direct) return direct.fullSlug;

  let pathname = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      pathname = new URL(trimmed).pathname;
    } catch {
      return null;
    }
  } else {
    pathname = trimmed.split(/[?#]/)[0] ?? "";
  }

  const lacakMatch = /(?:^|\/)lacak\/([^/]+)\/?$/i.exec(pathname);
  if (!lacakMatch) return null;

  let candidate = lacakMatch[1]!;
  try {
    candidate = decodeURIComponent(candidate);
  } catch {
    return null;
  }

  return parsePublicTrackingSlug(candidate)?.fullSlug ?? null;
}
