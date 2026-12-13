import { createHash } from "node:crypto";
import { getValidatedIpHashSalt } from "./secrets";

export type ClickDevice = "mobile" | "desktop" | "tablet" | "bot" | "unknown";

/**
 * Extracts the client IP address prioritizing non-spoofable edge proxy headers (DEC-022).
 * Precedence:
 * 1. `x-vercel-forwarded-for` (overwritten by Vercel Edge Network; cannot be spoofed by clients)
 * 2. `x-real-ip` (overwritten by Vercel / trusted single-hop reverse proxy)
 * 3. Rightmost entry of `x-forwarded-for` (proxy-appended peer IP, ignoring client-prepended values)
 * `cf-connecting-ip` is intentionally NOT read because Portal E-BIO is hosted directly on Vercel
 * (not behind Cloudflare Proxy), so trusting it would allow client header spoofing.
 * Never persisted in plaintext — always pass through `hashIp()`.
 */
export function extractClientIp(headers: Headers): string {
  const vercelForwarded = headers.get("x-vercel-forwarded-for");
  if (vercelForwarded) {
    const first = vercelForwarded
      .split(",")
      .map((part) => part.trim())
      .find(Boolean);
    if (first) return first;
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const entries = forwardedFor
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
    const rightmost = entries[entries.length - 1];
    if (rightmost) return rightmost;
  }

  return "127.0.0.1";
}

/**
 * Computes a salted SHA-256 hash of an IP address for privacy-safe analytics and rate limiting.
 * Requires a valid non-placeholder `IP_HASH_SALT` (no static fallback — F-22 / F-43).
 */
export function hashIp(rawIp: string, explicitSalt?: string): string {
  const salt = explicitSalt !== undefined ? explicitSalt.trim() : getValidatedIpHashSalt();
  if (!salt) {
    throw new Error("IP_HASH_SALT tidak boleh kosong.");
  }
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
