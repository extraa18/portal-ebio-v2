import { randomBytes } from "node:crypto";
import { z } from "zod";
import { SYSTEM_RESERVED_SLUGS } from "@/db/defaults";

export const SLUG_MIN_LENGTH = 2;
export const SLUG_MAX_LENGTH = 64;
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// Unambiguous lowercase alphabet (excludes 0/o and 1/l/i for printed posters)
const READABLE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export type SlugValidationResult =
  | { valid: true; slug: string }
  | {
      valid: false;
      code: "EMPTY" | "TOO_SHORT" | "TOO_LONG" | "INVALID_FORMAT" | "RESERVED";
      message: string;
    };

export type UrlValidationResult =
  | { valid: true; url: string; hostname: string }
  | {
      valid: false;
      code: "EMPTY" | "INVALID_URL" | "INVALID_SCHEME" | "BLOCKED_DOMAIN" | "REDIRECT_LOOP";
      message: string;
    };

export type RedirectLinkCandidate = {
  id: number;
  slug: string;
  targetUrl: string;
  active: boolean;
  expiresAt: Date | null;
};

export type RedirectDecision =
  | { status: "not_found" }
  | { status: "inactive"; link: RedirectLinkCandidate }
  | { status: "expired"; link: RedirectLinkCandidate }
  | { status: "redirect"; targetUrl: string; link: RedirectLinkCandidate };

/**
 * Normalizes a user-supplied alias to trimmed lowercase.
 */
export function normalizeSlug(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Validates custom alias format and ensures it does not collide with system or admin reserved slugs.
 */
export function validateSlug(
  raw: string,
  reservedSlugs: readonly string[] = SYSTEM_RESERVED_SLUGS,
): SlugValidationResult {
  const slug = normalizeSlug(raw);

  if (!slug) {
    return { valid: false, code: "EMPTY", message: "Alias tidak boleh kosong." };
  }

  if (slug.length < SLUG_MIN_LENGTH) {
    return {
      valid: false,
      code: "TOO_SHORT",
      message: `Alias minimal ${SLUG_MIN_LENGTH} karakter.`,
    };
  }

  if (slug.length > SLUG_MAX_LENGTH) {
    return {
      valid: false,
      code: "TOO_LONG",
      message: `Alias maksimal ${SLUG_MAX_LENGTH} karakter.`,
    };
  }

  if (!SLUG_PATTERN.test(slug)) {
    return {
      valid: false,
      code: "INVALID_FORMAT",
      message: "Alias hanya boleh berisi huruf, angka, dan tanda hubung (-) di tengah tanpa spasi.",
    };
  }

  const reservedSet = new Set<string>([
    ...SYSTEM_RESERVED_SLUGS.map((item) => item.toLowerCase()),
    ...reservedSlugs.map((item) => item.trim().toLowerCase()),
  ]);

  if (reservedSet.has(slug)) {
    return {
      valid: false,
      code: "RESERVED",
      message: `Alias "${slug}" dicadangkan oleh sistem portal dan tidak dapat digunakan.`,
    };
  }

  return { valid: true, slug };
}

function normalizeHostname(rawHost: string): string {
  return rawHost
    .trim()
    .toLowerCase()
    .replace(/^www\./, "")
    .replace(/:\d+$/, "");
}

function matchesDomainOrSubdomain(hostname: string, blocked: string): boolean {
  const cleanHost = normalizeHostname(hostname);
  const cleanBlocked = normalizeHostname(blocked);
  if (!cleanBlocked) return false;
  return cleanHost === cleanBlocked || cleanHost.endsWith(`.${cleanBlocked}`);
}

/**
 * Validates destination URL scheme (`http:` / `https:`), rejects blocked domains,
 * and prevents redirect loops back to the portal's own host.
 */
export function validateTargetUrl(
  rawUrl: string,
  options: {
    blockedDomains?: readonly string[];
    ownHosts?: readonly string[];
  } = {},
): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, code: "EMPTY", message: "URL tujuan wajib diisi." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      code: "INVALID_URL",
      message: "Format URL tidak valid. Sertakan awalan https:// atau http://.",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      valid: false,
      code: "INVALID_SCHEME",
      message: "Hanya tautan dengan skema http:// atau https:// yang diizinkan.",
    };
  }

  const hostname = normalizeHostname(parsed.hostname);
  if (!hostname || (!hostname.includes(".") && hostname !== "localhost")) {
    return {
      valid: false,
      code: "INVALID_URL",
      message: "Domain tujuan pada URL tidak valid.",
    };
  }

  const ownHosts = (options.ownHosts ?? []).map(normalizeHostname).filter(Boolean);
  for (const ownHost of ownHosts) {
    if (hostname === ownHost) {
      return {
        valid: false,
        code: "REDIRECT_LOOP",
        message: "URL tujuan tidak boleh mengarah ke domain portal ini sendiri.",
      };
    }
  }

  const blockedDomains = options.blockedDomains ?? [];
  for (const blocked of blockedDomains) {
    if (matchesDomainOrSubdomain(hostname, blocked)) {
      return {
        valid: false,
        code: "BLOCKED_DOMAIN",
        message: `Domain tujuan "${hostname}" masuk dalam daftar domain yang diblokir.`,
      };
    }
  }

  return {
    valid: true,
    url: parsed.toString(),
    hostname,
  };
}

/**
 * Validates an optional expiration date/time string and ensures it is strictly in the future.
 */
export function validateExpiresAt(
  rawExpiresAt: string | null | undefined,
  now: Date = new Date(),
): { valid: true; date: Date | null } | { valid: false; message: string } {
  if (!rawExpiresAt || !rawExpiresAt.trim()) {
    return { valid: true, date: null };
  }

  // If caller passes YYYY-MM-DD (date input), treat expiration as end of that day in WIB (+07:00)
  const trimmed = rawExpiresAt.trim();
  const normalizedIso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T23:59:59+07:00` : trimmed;

  const parsed = new Date(normalizedIso);
  if (Number.isNaN(parsed.getTime())) {
    return { valid: false, message: "Format tanggal kedaluwarsa tidak valid." };
  }

  if (parsed.getTime() <= now.getTime()) {
    return {
      valid: false,
      message: "Tanggal kedaluwarsa harus berada di masa mendatang.",
    };
  }

  return { valid: true, date: parsed };
}

/**
 * Generates a cryptographically random, visually unambiguous slug (no 0/o/1/l/i).
 */
export function generateReadableSlug(length = 6): string {
  const bytes = randomBytes(length * 2);
  let result = "";
  let i = 0;

  while (result.length < length) {
    const byte = bytes[i % bytes.length] ?? 0;
    // Rejection sampling avoids modulo bias across the 31-character alphabet
    if (byte < 248) {
      result += READABLE_ALPHABET[byte % READABLE_ALPHABET.length];
    }
    i++;
    if (i >= bytes.length && result.length < length) {
      const extra = randomBytes(length);
      for (const b of extra) {
        if (result.length < length && b < 248) {
          result += READABLE_ALPHABET[b % READABLE_ALPHABET.length];
        }
      }
    }
  }

  return result;
}

/**
 * Pure redirect resolution logic for unit testing and route handlers.
 */
export function resolveRedirectDecision(
  link: RedirectLinkCandidate | null,
  now: Date = new Date(),
): RedirectDecision {
  if (!link) {
    return { status: "not_found" };
  }
  if (!link.active) {
    return { status: "inactive", link };
  }
  if (link.expiresAt && link.expiresAt.getTime() <= now.getTime()) {
    return { status: "expired", link };
  }
  return { status: "redirect", targetUrl: link.targetUrl, link };
}

// Zod schemas for server-side Route Handler / Server Action validation
export const createShortlinkPayloadSchema = z.object({
  targetUrl: z.string().trim().min(1, "URL tujuan wajib diisi.").max(2048, "URL terlalu panjang."),
  customSlug: z.string().trim().max(SLUG_MAX_LENGTH).optional().or(z.literal("")),
  title: z.string().trim().max(120, "Judul maksimal 120 karakter.").optional().or(z.literal("")),
  expiresAt: z.string().trim().optional().nullable(),
});

export const updateShortlinkPayloadSchema = z.object({
  targetUrl: z.string().trim().min(1, "URL tujuan wajib diisi.").max(2048, "URL terlalu panjang."),
  title: z.string().trim().max(120, "Judul maksimal 120 karakter.").optional().nullable(),
  expiresAt: z.string().trim().optional().nullable(),
  active: z.boolean().optional(),
});
