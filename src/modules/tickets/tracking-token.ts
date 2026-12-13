import crypto from "node:crypto";
import { PUBLIC_TOKEN_ALPHABET, PUBLIC_TOKEN_LENGTH } from "./tracking-token-shared";

export * from "./tracking-token-shared";

// Largest multiple of alphabet length (31) <= 256 for rejection sampling without modulo bias
const UNBIASED_BYTE_LIMIT =
  Math.floor(256 / PUBLIC_TOKEN_ALPHABET.length) * PUBLIC_TOKEN_ALPHABET.length; // 248

/**
 * Cryptographically generates an 8-character tracking token without modulo bias (DEC-024 / F-15).
 */
export function generatePublicTrackingToken(): string {
  const chars: string[] = [];
  while (chars.length < PUBLIC_TOKEN_LENGTH) {
    const bytes = crypto.randomBytes(16);
    for (const byte of bytes) {
      if (byte < UNBIASED_BYTE_LIMIT) {
        chars.push(PUBLIC_TOKEN_ALPHABET[byte % PUBLIC_TOKEN_ALPHABET.length]!);
        if (chars.length === PUBLIC_TOKEN_LENGTH) break;
      }
    }
  }
  return chars.join("");
}

/**
 * Constant-time equality check for 8-character public tracking tokens.
 */
export function constantTimeTokenEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
