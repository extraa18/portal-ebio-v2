import { createHash } from "node:crypto";

export type ClickDevice = "mobile" | "desktop" | "tablet" | "bot" | "unknown";

/**
 * Extracts the best-effort client IP address from reverse proxy headers (Vercel / Cloudflare).
 * Never persisted in plaintext — always pass through `hashIp()`.
 */
export function extractClientIp(headers: Headers): string {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const first = forwardedFor.split(",")[0]?.trim();
    if (first) return first;
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  return "127.0.0.1";
}

/**
 * Computes a salted SHA-256 hash of an IP address for privacy-safe analytics and rate limiting.
 */
export function hashIp(
  rawIp: string,
  salt = process.env.IP_HASH_SALT ?? "dev-fallback-salt",
): string {
  return createHash("sha256").update(`${salt}:${rawIp.trim()}`).digest("hex");
}

/**
 * Lightweight User-Agent device classifier matching the `link_clicks_device_chk` constraint.
 */
export function detectDevice(userAgent: string | null): ClickDevice {
  if (!userAgent) return "unknown";
  const ua = userAgent.toLowerCase();

  if (
    /bot|crawler|spider|slurp|facebookexternalhit|whatsapp|telegrambot|discordbot|preview|curl|wget|headless/i.test(
      ua,
    )
  ) {
    return "bot";
  }

  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    return "tablet";
  }

  if (/mobile|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) {
    return "mobile";
  }

  if (/windows|macintosh|linux|cros|x11/i.test(ua)) {
    return "desktop";
  }

  return "unknown";
}

/**
 * Normalizes a raw HTTP Referer header to a clean lowercase hostname (or "direct").
 */
export function normalizeReferrer(refererHeader: string | null): string {
  if (!refererHeader?.trim()) return "direct";

  try {
    const url = new URL(refererHeader.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return "direct";
    }
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    // Collapse common mobile/link-shim subdomains for cleaner reporting
    if (host === "l.instagram.com" || host === "lm.instagram.com") return "instagram.com";
    if (host === "l.facebook.com" || host === "lm.facebook.com" || host === "m.facebook.com") {
      return "facebook.com";
    }
    if (host === "t.co") return "x.com";
    return host || "direct";
  } catch {
    return "direct";
  }
}
