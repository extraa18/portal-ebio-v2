import { describe, expect, it } from "vitest";
import {
  generateReadableSlug,
  normalizeSlug,
  resolveRedirectDecision,
  SLUG_PATTERN,
  validateExpiresAt,
  validateSlug,
  validateTargetUrl,
} from "./validation";

describe("shortener slug validation & normalization", () => {
  it("normalizes uppercase and whitespace to lowercase", () => {
    expect(normalizeSlug("  Webinar-PENS-2026  ")).toBe("webinar-pens-2026");
    const result = validateSlug("  Oprec-EBIO-2026 ");
    expect(result).toEqual({ valid: true, slug: "oprec-ebio-2026" });
  });

  it("accepts valid alphanumeric and hyphenated slugs", () => {
    expect(validateSlug("ab").valid).toBe(true);
    expect(validateSlug("daftar-seminar-2026").valid).toBe(true);
    expect(validateSlug("qr99").valid).toBe(true);
  });

  it("rejects empty, too short, too long, and malformed slugs", () => {
    expect(validateSlug("").valid).toBe(false);
    expect(validateSlug("a")).toMatchObject({ valid: false, code: "TOO_SHORT" });
    expect(validateSlug("a".repeat(65))).toMatchObject({ valid: false, code: "TOO_LONG" });
    expect(validateSlug("webinar nasional")).toMatchObject({
      valid: false,
      code: "INVALID_FORMAT",
    });
    expect(validateSlug("webinar_2026")).toMatchObject({ valid: false, code: "INVALID_FORMAT" });
    expect(validateSlug("-leading")).toMatchObject({ valid: false, code: "INVALID_FORMAT" });
    expect(validateSlug("trailing-")).toMatchObject({ valid: false, code: "INVALID_FORMAT" });
    expect(validateSlug("double--hyphen")).toMatchObject({ valid: false, code: "INVALID_FORMAT" });
  });

  it("rejects both system reserved slugs and admin dynamic reserved slugs (case-insensitive)", () => {
    expect(validateSlug("admin")).toMatchObject({ valid: false, code: "RESERVED" });
    expect(validateSlug("ADMIN")).toMatchObject({ valid: false, code: "RESERVED" });
    expect(validateSlug("pendekkan")).toMatchObject({ valid: false, code: "RESERVED" });
    expect(validateSlug("lacak")).toMatchObject({ valid: false, code: "RESERVED" });
    expect(validateSlug("api")).toMatchObject({ valid: false, code: "RESERVED" });
    expect(validateSlug("akses-ditolak")).toMatchObject({ valid: false, code: "RESERVED" });
    expect(validateSlug("AKSES-DITOLAK")).toMatchObject({ valid: false, code: "RESERVED" });
    expect(validateSlug("opengraph-image")).toMatchObject({ valid: false, code: "RESERVED" });
    expect(validateSlug("icon")).toMatchObject({ valid: false, code: "RESERVED" });
    expect(validateSlug("kabinet-khusus", ["kabinet-khusus"])).toMatchObject({
      valid: false,
      code: "RESERVED",
    });
  });

  it("generates readable random slugs without ambiguous characters (0/o/1/l/i)", () => {
    for (let i = 0; i < 40; i++) {
      const slug = generateReadableSlug(6);
      expect(slug).toHaveLength(6);
      expect(SLUG_PATTERN.test(slug)).toBe(true);
      expect(slug).not.toMatch(/[0o1li]/);
    }
  });
});

describe("shortener target URL validation", () => {
  const options = {
    blockedDomains: ["bit.ly", "grabify.link"],
    ownHosts: ["ebio.my.id", "localhost"],
  };

  it("accepts valid http and https URLs", () => {
    const httpsRes = validateTargetUrl("https://pens.ac.id/beasiswa?ref=ebio", options);
    expect(httpsRes.valid).toBe(true);

    const httpRes = validateTargetUrl("http://example.org/doc", options);
    expect(httpRes.valid).toBe(true);
  });

  it("rejects non-http(s) schemes", () => {
    expect(validateTargetUrl("javascript:alert(1)", options)).toMatchObject({
      valid: false,
      code: "INVALID_SCHEME",
    });
    expect(validateTargetUrl("data:text/html,<h1>x</h1>", options)).toMatchObject({
      valid: false,
      code: "INVALID_SCHEME",
    });
    expect(validateTargetUrl("ftp://files.example.org/a.zip", options)).toMatchObject({
      valid: false,
      code: "INVALID_SCHEME",
    });
  });

  it("rejects blocked domains and their subdomains", () => {
    expect(validateTargetUrl("https://bit.ly/abc123", options)).toMatchObject({
      valid: false,
      code: "BLOCKED_DOMAIN",
    });
    expect(validateTargetUrl("https://sub.GRABIFY.link/track", options)).toMatchObject({
      valid: false,
      code: "BLOCKED_DOMAIN",
    });
  });

  it("rejects redirect loops back to own portal host", () => {
    expect(validateTargetUrl("https://ebio.my.id/webinar", options)).toMatchObject({
      valid: false,
      code: "REDIRECT_LOOP",
    });
    expect(validateTargetUrl("https://www.ebio.my.id/pendekkan", options)).toMatchObject({
      valid: false,
      code: "REDIRECT_LOOP",
    });
    expect(validateTargetUrl("http://localhost:3000/test", options)).toMatchObject({
      valid: false,
      code: "REDIRECT_LOOP",
    });
  });

  it("rejects empty or malformed URLs", () => {
    expect(validateTargetUrl("", options)).toMatchObject({ valid: false, code: "EMPTY" });
    expect(validateTargetUrl("not-a-url", options)).toMatchObject({
      valid: false,
      code: "INVALID_URL",
    });
  });

  it("rejects credentials, localhost, all IP literals, private/metadata IPs, trailing dots, double www, and own subdomains (F-14)", () => {
    const prodOptions = {
      blockedDomains: ["bit.ly", "grabify.link"],
      ownHosts: ["ebio.my.id"],
    };

    // Embedded credentials (phishing user:pass@host)
    expect(validateTargetUrl("https://ebio.my.id@evil.example/login", prodOptions).valid).toBe(
      false,
    );
    expect(validateTargetUrl("https://user:pass@example.org/", prodOptions).valid).toBe(false);

    // Localhost & internal TLDs
    expect(validateTargetUrl("http://localhost/admin", prodOptions).valid).toBe(false);
    expect(validateTargetUrl("http://sub.localhost:3000/", prodOptions).valid).toBe(false);
    expect(validateTargetUrl("http://printer.local/", prodOptions).valid).toBe(false);
    expect(validateTargetUrl("http://metadata.internal/", prodOptions).valid).toBe(false);

    // All IP literals (loopback, private, cloud metadata, public IPv4/IPv6, decimal/hex/octal)
    for (const ipUrl of [
      "http://127.0.0.1/secret",
      "http://10.0.0.1/router",
      "http://172.16.0.1/",
      "http://192.168.1.1/",
      "http://169.254.169.254/latest/meta-data/",
      "http://8.8.8.8/",
      "http://[::1]/",
      "http://[fe80::1]/",
      "http://[::ffff:127.0.0.1]/",
      "http://2130706433/",
      "http://0x7f000001/",
      "http://0177.0.0.1/",
    ]) {
      expect(validateTargetUrl(ipUrl, prodOptions).valid, `must reject ${ipUrl}`).toBe(false);
    }

    // Trailing FQDN dots & repeated www prefixes on blocked domains
    expect(validateTargetUrl("https://bit.ly./abc", prodOptions)).toMatchObject({
      valid: false,
      code: "BLOCKED_DOMAIN",
    });
    expect(validateTargetUrl("https://www.www.bit.ly/abc", prodOptions)).toMatchObject({
      valid: false,
      code: "BLOCKED_DOMAIN",
    });
    expect(validateTargetUrl("https://sub.bit.ly./abc", prodOptions)).toMatchObject({
      valid: false,
      code: "BLOCKED_DOMAIN",
    });

    // Trailing FQDN dots, repeated www prefixes, and subdomains on own portal host
    expect(validateTargetUrl("https://ebio.my.id./webinar", prodOptions)).toMatchObject({
      valid: false,
      code: "REDIRECT_LOOP",
    });
    expect(validateTargetUrl("https://www.www.ebio.my.id/webinar", prodOptions)).toMatchObject({
      valid: false,
      code: "REDIRECT_LOOP",
    });
    expect(validateTargetUrl("https://sub.ebio.my.id/webinar", prodOptions)).toMatchObject({
      valid: false,
      code: "REDIRECT_LOOP",
    });
  });

  it("rejects IDN homograph / punycode (xn--) URLs by default unless explicitly allowed (F-33)", () => {
    const prodOptions = {
      blockedDomains: ["bit.ly"],
      ownHosts: ["ebio.my.id"],
    };

    // Cyrillic 'е' (U+0435) homograph of ebio.my.id -> xn--bio-qdd.my.id
    expect(validateTargetUrl("https://\u0435bio.my.id/login", prodOptions)).toMatchObject({
      valid: false,
      code: "PUNYCODE_NOT_ALLOWED",
    });
    // Direct punycode label on root or subdomain
    expect(validateTargetUrl("https://xn--pple-43d.com/verify", prodOptions)).toMatchObject({
      valid: false,
      code: "PUNYCODE_NOT_ALLOWED",
    });
    expect(validateTargetUrl("https://xn--sub-0qa.example.org/x", prodOptions)).toMatchObject({
      valid: false,
      code: "PUNYCODE_NOT_ALLOWED",
    });

    // Explicitly allowed via allowedPunycodeDomains
    expect(
      validateTargetUrl("https://xn--bcher-kva.example/doc", {
        ...prodOptions,
        allowedPunycodeDomains: ["xn--bcher-kva.example"],
      }),
    ).toMatchObject({
      valid: true,
      hostname: "xn--bcher-kva.example",
    });

    // Non-matching punycode domain stays rejected even if another punycode domain is allowed
    expect(
      validateTargetUrl("https://\u0435bio.my.id/login", {
        ...prodOptions,
        allowedPunycodeDomains: ["xn--bcher-kva.example"],
      }),
    ).toMatchObject({
      valid: false,
      code: "PUNYCODE_NOT_ALLOWED",
    });
  });
});

describe("expiration date validation", () => {
  const now = new Date("2026-12-12T10:00:00.000Z");

  it("allows empty expiration for permanent links", () => {
    expect(validateExpiresAt(null, now)).toEqual({ valid: true, date: null });
    expect(validateExpiresAt("", now)).toEqual({ valid: true, date: null });
  });

  it("accepts future dates and rejects past dates", () => {
    const future = validateExpiresAt("2026-12-20", now);
    expect(future.valid).toBe(true);

    const past = validateExpiresAt("2026-12-10", now);
    expect(past.valid).toBe(false);

    const exactNow = validateExpiresAt("2026-12-12T10:00:00.000Z", now);
    expect(exactNow.valid).toBe(false);

    // F-30: impossible calendar dates must not silently roll over to March
    expect(validateExpiresAt("2027-02-31", now).valid).toBe(false);
    expect(validateExpiresAt("2027-02-29", now).valid).toBe(false);
    expect(validateExpiresAt("2027-99-99", now).valid).toBe(false);
  });
});

describe("redirect decision logic", () => {
  const now = new Date("2026-12-12T10:00:00.000Z");

  const baseLink = {
    id: 1,
    slug: "webinar-2026",
    targetUrl: "https://pens.ac.id/webinar",
    active: true,
    expiresAt: null as Date | null,
  };

  it("redirects active links without expiration or with future expiration", () => {
    expect(resolveRedirectDecision(baseLink, now)).toMatchObject({
      status: "redirect",
      targetUrl: "https://pens.ac.id/webinar",
    });

    const withFutureExpiry = { ...baseLink, expiresAt: new Date("2026-12-25T16:59:59.000Z") };
    expect(resolveRedirectDecision(withFutureExpiry, now)).toMatchObject({
      status: "redirect",
      targetUrl: "https://pens.ac.id/webinar",
    });
  });

  it("returns inactive status when link is deactivated", () => {
    expect(resolveRedirectDecision({ ...baseLink, active: false }, now)).toMatchObject({
      status: "inactive",
    });
  });

  it("returns expired status when link is past expiresAt", () => {
    const expired = { ...baseLink, expiresAt: new Date("2026-12-12T09:59:59.000Z") };
    expect(resolveRedirectDecision(expired, now)).toMatchObject({
      status: "expired",
    });
  });

  it("returns not_found when link does not exist", () => {
    expect(resolveRedirectDecision(null, now)).toEqual({ status: "not_found" });
  });
});
