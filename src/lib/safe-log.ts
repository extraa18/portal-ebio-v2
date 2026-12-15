import { getPgErrorCode } from "@/db/errors";
import { truncateSurrogateSafe } from "@/lib/text-sanitize";

const TELEGRAM_BOT_TOKEN_RE = /\b(?:bot)?\d{5,12}:[A-Za-z0-9_-]{10,}\b/g;
const TRACKING_TOKEN_RE = /\b(SRT|DSN|KSL|INV)-(\d{4,6})-[a-z0-9]{8}\b/gi;
const SUPERGROUP_CHAT_ID_RE = /-100\d{5,}/g;
const LABELED_CHAT_ID_RE = /(chat_id\s*[:=]\s*["']?)-?\d+(["']?)/gi;
const ID_PHONE_RE = /\b(?:08|628)\d{7,12}\b/g;
const HTML_TAG_RE = /<[^>]{1,160}>/g;
const POSTGRES_URI_RE = /\bpostgres(?:ql)?:\/\/[^\s"'<>]+/gi;
const SUPABASE_KEY_RE = /\bsb_(?:secret|publishable)_[A-Za-z0-9_-]{8,}\b/g;
const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{4,}\b/g;
const BEARER_TOKEN_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi;

function scrubSensitiveText(raw: string): string {
  let text = raw;

  // Replace configured runtime secrets if they ever appear in error text
  for (const envKey of [
    "TELEGRAM_BOT_TOKEN",
    "TELEGRAM_WEBHOOK_SECRET",
    "SUPABASE_SERVICE_ROLE_KEY",
    "CRON_SECRET",
    "IP_HASH_SALT",
    "DATABASE_URL",
    "DIRECT_URL",
  ]) {
    const val = process.env[envKey]?.trim();
    if (val && val.length >= 6) {
      text = text.replaceAll(val, "[REDACTED]");
    }
  }

  // Never dump Drizzle's full `Failed query: ... params: [...]` payload into server logs
  if (/Failed query:/i.test(text)) {
    text = "Database query failed";
  }

  text = text
    .replace(POSTGRES_URI_RE, "[REDACTED_DB_URI]")
    .replace(SUPABASE_KEY_RE, "[REDACTED_KEY]")
    .replace(JWT_RE, "[REDACTED_JWT]")
    .replace(BEARER_TOKEN_RE, "Bearer [REDACTED_TOKEN]")
    .replace(TELEGRAM_BOT_TOKEN_RE, "[REDACTED_TOKEN]")
    .replace(TRACKING_TOKEN_RE, "$1-$2-[REDACTED_TOKEN]")
    .replace(LABELED_CHAT_ID_RE, "$1[REDACTED_CHAT_ID]$2")
    .replace(SUPERGROUP_CHAT_ID_RE, "[REDACTED_CHAT_ID]")
    .replace(ID_PHONE_RE, "[REDACTED_PHONE]")
    .replace(HTML_TAG_RE, "[REDACTED_HTML]")
    .replace(/\s+/g, " ")
    .trim();

  return truncateSurrogateSafe(text, 240, "...");
}

/**
 * Formats an error into a compact single-line string safe for Vercel/server logs (F-38 / NEW-05).
 * Strips raw Drizzle query params, DB URIs, secrets/tokens, Telegram `chat_id`, HTML payloads, and tracking tokens.
 */
export function sanitizeForLog(error: unknown): string {
  const pgCode = getPgErrorCode(error);
  const name = error instanceof Error && error.name ? error.name : typeof error;
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : typeof error === "object" &&
            error !== null &&
            "message" in error &&
            typeof (error as { message?: unknown }).message === "string"
          ? (error as { message: string }).message
          : "Unexpected error";

  const scrubbed = scrubSensitiveText(rawMessage);
  return pgCode ? `${name} (pgCode=${pgCode}): ${scrubbed}` : `${name}: ${scrubbed}`;
}

/**
 * Logs a sanitized error string to `console.error` without ever passing raw error objects
 * (`DrizzleQueryError.params`, Telegram payloads, `chat_id`, or tokens).
 */
export function logSafeError(context: string, error: unknown): void {
  console.error(`${context} ${sanitizeForLog(error)}`);
}
