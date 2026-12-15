import crypto from "node:crypto";

const PLACEHOLDER_PREFIXES = [
  "replace-with",
  "replace_with",
  "your-",
  "your_",
  "change-me",
  "change_me",
  "changeme",
  "placeholder",
  "example",
  "dummy",
  "dev-fallback",
  "dev_fallback",
  "default-",
  "default_",
  "sample-",
  "sample_",
] as const;

const PLACEHOLDER_SUBSTRINGS = [
  "replace-with-",
  "at-least-32-random",
  "random-cron-secret",
  "random-webhook-secret",
  "your-secret",
  "change-me",
  "changeme",
  "placeholder",
  "dev-fallback",
  "xxxx",
] as const;

const MIN_SECRET_LENGTH = 16;

/**
 * Returns true if a secret/salt is missing, too short (< 16 chars), wrapped in `<...>`,
 * or matches a known `.env.example` placeholder pattern (F-22).
 */
export function isWeakOrPlaceholderSecret(raw: string | null | undefined): boolean {
  const value = raw?.trim() ?? "";
  if (value.length < MIN_SECRET_LENGTH) {
    return true;
  }

  if (value.startsWith("<") && value.endsWith(">")) {
    return true;
  }

  const lower = value.toLowerCase();
  if (PLACEHOLDER_PREFIXES.some((prefix) => lower.startsWith(prefix))) {
    return true;
  }
  if (PLACEHOLDER_SUBSTRINGS.some((needle) => lower.includes(needle))) {
    return true;
  }

  // Reject trivial single-character repetition (e.g. "aaaaaaaaaaaaaaaa")
  if (new Set(lower).size < 4) {
    return true;
  }

  return false;
}

/**
 * Returns a validated `CRON_SECRET`, or `null` if unset/short/placeholder (fail closed).
 */
export function getValidatedCronSecret(): string | null {
  const secret = process.env.CRON_SECRET?.trim() ?? "";
  if (isWeakOrPlaceholderSecret(secret)) {
    return null;
  }
  return secret;
}

export class ServerConfigError extends Error {
  readonly code = "SERVER_CONFIG_ERROR";

  constructor(message: string) {
    super(message);
    this.name = "ServerConfigError";
  }
}

export function isServerConfigError(err: unknown): err is ServerConfigError {
  return (
    err instanceof ServerConfigError || (err instanceof Error && err.name === "ServerConfigError")
  );
}

/**
 * Constant-time authorization helper for `/api/cron/*` endpoints (F-22 / NEW-08):
 * - Returns generic HTTP `503` (`SERVER_CONFIG_ERROR`, without exposing env names) when `CRON_SECRET`
 *   is missing, short, or placeholder, while logging the diagnostic server-side only.
 * - Returns HTTP `401` (`UNAUTHORIZED`) when `CRON_SECRET` is configured but Bearer header is missing/wrong.
 */
export function authorizeCronRequest(
  request: Request,
): { ok: true } | { ok: false; status: 401 | 503; code: string; message: string } {
  const secret = getValidatedCronSecret();
  if (!secret) {
    console.error(
      "[security/config] Cron endpoint disabled: CRON_SECRET is missing, short, or uses a placeholder value.",
    );
    return {
      ok: false,
      status: 503,
      code: "SERVER_CONFIG_ERROR",
      message:
        "Layanan sementara tidak tersedia karena konfigurasi server belum lengkap. Hubungi admin portal.",
    };
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", message: "Unauthorized." };
  }

  const provided = authHeader.slice("Bearer ".length).trim();
  if (!provided) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", message: "Unauthorized." };
  }

  const a = crypto.createHash("sha256").update(provided).digest();
  const b = crypto.createHash("sha256").update(secret).digest();
  if (!crypto.timingSafeEqual(a, b)) {
    return { ok: false, status: 401, code: "UNAUTHORIZED", message: "Unauthorized." };
  }

  return { ok: true };
}

/**
 * Returns a validated `IP_HASH_SALT`. Logs diagnostic details server-side only and throws
 * a generic `ServerConfigError` (without env var names) if missing, short, or placeholder (F-22 / NEW-08).
 */
export function getValidatedIpHashSalt(): string {
  const salt = process.env.IP_HASH_SALT?.trim() ?? "";
  if (isWeakOrPlaceholderSecret(salt)) {
    console.error(
      "[security/config] Request rejected: IP_HASH_SALT is missing, short, or uses a placeholder value.",
    );
    throw new ServerConfigError(
      "Layanan sementara tidak tersedia karena konfigurasi keamanan server belum lengkap. Hubungi admin portal.",
    );
  }
  return salt;
}

/**
 * Best-effort optional dead-man's switch ping (e.g., Healthchecks.io) after a cron job succeeds.
 * Only sends to `https://` URLs with a short 4-second timeout and never throws or logs ping URLs.
 */
export async function pingHealthcheckUrl(rawUrl: string | undefined): Promise<boolean> {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return false;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;

    const res = await fetch(parsed.toString(), {
      method: "GET",
      signal: AbortSignal.timeout(4_000),
      cache: "no-store",
    });
    return res.ok;
  } catch {
    return false;
  }
}
