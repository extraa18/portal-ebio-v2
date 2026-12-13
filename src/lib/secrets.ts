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

/**
 * Returns a validated `IP_HASH_SALT`. Throws immediately if missing, short, or placeholder —
 * strictly NO static fallback salt (F-22 / F-43).
 */
export function getValidatedIpHashSalt(): string {
  const salt = process.env.IP_HASH_SALT?.trim() ?? "";
  if (isWeakOrPlaceholderSecret(salt)) {
    throw new Error(
      "IP_HASH_SALT belum dikonfigurasi dengan benar: wajib diisi minimal 16 karakter acak dan bukan nilai placeholder.",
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
