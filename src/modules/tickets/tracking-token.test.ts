import { describe, expect, it } from "vitest";
import {
  PUBLIC_TOKEN_ALPHABET,
  PUBLIC_TOKEN_LENGTH,
  extractTrackingSlugFromUserInput,
  formatPublicTrackingCode,
  generatePublicTrackingToken,
  isValidPublicTrackingToken,
  parsePublicTrackingSlug,
} from "./tracking-token";

describe("F-15 — Public Tracking Token Generator & Parser", () => {
  it("uses an unambiguous 31-char lowercase alphanumeric alphabet without 0/o/1/l/i", () => {
    expect(PUBLIC_TOKEN_LENGTH).toBe(8);
    expect(PUBLIC_TOKEN_ALPHABET).toBe("abcdefghjkmnpqrstuvwxyz23456789");
    expect(PUBLIC_TOKEN_ALPHABET).toHaveLength(31);
    for (const forbidden of ["0", "o", "1", "l", "i", "O", "I", "L"]) {
      expect(PUBLIC_TOKEN_ALPHABET).not.toContain(forbidden);
    }
  });

  it("generates 500 unique cryptographic 8-char tokens strictly within the allowed alphabet", () => {
    const generated = new Set<string>();
    const validRe = /^[abcdefghjkmnpqrstuvwxyz23456789]{8}$/;

    for (let i = 0; i < 500; i++) {
      const token = generatePublicTrackingToken();
      expect(token).toMatch(validRe);
      expect(isValidPublicTrackingToken(token)).toBe(true);
      generated.add(token);
    }

    expect(generated.size).toBe(500);
  });

  it("formats and parses full tokenized tracking slugs case-insensitively while rejecting short/invalid codes", () => {
    expect(formatPublicTrackingCode("SRT-0142", "k7m2x9q4")).toBe("SRT-0142-k7m2x9q4");

    expect(parsePublicTrackingSlug("SRT-0142-k7m2x9q4")).toEqual({
      code: "SRT-0142",
      token: "k7m2x9q4",
      fullSlug: "SRT-0142-k7m2x9q4",
    });

    expect(parsePublicTrackingSlug("  srt-0142-K7M2X9Q4  ")).toEqual({
      code: "SRT-0142",
      token: "k7m2x9q4",
      fullSlug: "SRT-0142-k7m2x9q4",
    });

    expect(parsePublicTrackingSlug("INV-12345-abcdefgh")).toEqual({
      code: "INV-12345",
      token: "abcdefgh",
      fullSlug: "INV-12345-abcdefgh",
    });

    // Must reject short codes without token, ambiguous chars, wrong lengths, and bad prefixes
    const rejected = [
      "",
      "SRT-0142",
      "INV-0001",
      "SRT-0142-",
      "SRT-0142-k7m2x9q", // 7 chars
      "SRT-0142-k7m2x9q4a", // 9 chars
      "SRT-0142-0o1li234", // ambiguous chars
      "SRT-0142-k7m2x9q0", // contains 0
      "SRT-0142-k7m2x9qo", // contains o
      "SRT-0142-k7m2x9q1", // contains 1
      "SRT-0142-k7m2x9ql", // contains l
      "SRT-0142-k7m2x9qi", // contains i
      "XYZ-0142-k7m2x9q4", // invalid service prefix
      "SRT-0142-k7m2x9q4/extra",
      "SRT-0142-k7m2\nx9q4",
    ];

    for (const candidate of rejected) {
      expect(parsePublicTrackingSlug(candidate), `should reject "${candidate}"`).toBeNull();
    }
  });

  it("extracts full tracking slug from either bare codes or pasted /lacak/ URLs", () => {
    expect(extractTrackingSlugFromUserInput("SRT-0142-k7m2x9q4")).toBe("SRT-0142-k7m2x9q4");
    expect(
      extractTrackingSlugFromUserInput("https://portal-ebio.test/lacak/SRT-0142-k7m2x9q4?ref=wa"),
    ).toBe("SRT-0142-k7m2x9q4");
    expect(extractTrackingSlugFromUserInput("/lacak/inv-0001-ABCDEFGH")).toBe("INV-0001-abcdefgh");
    expect(extractTrackingSlugFromUserInput("SRT-0142")).toBeNull();
    expect(extractTrackingSlugFromUserInput("https://portal-ebio.test/lacak/SRT-0142")).toBeNull();
  });
});
