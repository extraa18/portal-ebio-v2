import { describe, expect, it } from "vitest";
import { detectDevice, extractClientIp, hashIp, normalizeReferrer } from "./ip";

describe("extractClientIp anti-spoofing header precedence (F-16)", () => {
  it("prioritizes x-vercel-forwarded-for over spoofable x-forwarded-for", () => {
    const headers = new Headers({
      "x-forwarded-for": "203.0.113.9, 198.51.100.50",
      "x-vercel-forwarded-for": "198.51.100.77",
      "x-real-ip": "198.51.100.88",
    });
    expect(extractClientIp(headers)).toBe("198.51.100.77");
  });

  it("prefers x-real-ip and cf-connecting-ip over raw x-forwarded-for when Vercel header is absent", () => {
    const withRealIp = new Headers({
      "x-forwarded-for": "203.0.113.9",
      "x-real-ip": "198.51.100.88",
    });
    expect(extractClientIp(withRealIp)).toBe("198.51.100.88");

    const withCfIp = new Headers({
      "x-forwarded-for": "203.0.113.9",
      "cf-connecting-ip": "198.51.100.99",
    });
    expect(extractClientIp(withCfIp)).toBe("198.51.100.99");
  });

  it("uses rightmost proxy-appended IP when falling back to multi-hop x-forwarded-for", () => {
    const headers = new Headers({
      "x-forwarded-for": "203.0.113.9, 198.51.100.50",
    });
    expect(extractClientIp(headers)).toBe("198.51.100.50");
  });
});

describe("privacy-safe IP hashing & request telemetry helpers", () => {
  it("hashes IPs deterministically with salt without leaking raw IP", () => {
    const h1 = hashIp("203.0.113.42", "salt-a");
    const h2 = hashIp("203.0.113.42", "salt-a");
    const h3 = hashIp("203.0.113.42", "salt-b");

    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
    expect(h1).toHaveLength(64);
    expect(h1).not.toContain("203.0.113.42");
  });

  it("detects device classes cleanly", () => {
    expect(
      detectDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148"),
    ).toBe("mobile");
    expect(detectDevice("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15")).toBe(
      "tablet",
    );
    expect(
      detectDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0"),
    ).toBe("desktop");
    expect(detectDevice("WhatsApp/2.24.10 A")).toBe("bot");
    expect(detectDevice(null)).toBe("unknown");
  });

  it("normalizes referrer hostnames and collapses link shims", () => {
    expect(normalizeReferrer("https://l.instagram.com/?u=https%3A%2F%2Febio.my.id")).toBe(
      "instagram.com",
    );
    expect(normalizeReferrer("https://t.co/xyz")).toBe("x.com");
    expect(normalizeReferrer("https://www.pens.ac.id/berita")).toBe("pens.ac.id");
    expect(normalizeReferrer(null)).toBe("direct");
    expect(normalizeReferrer("not-a-valid-url")).toBe("direct");
  });
});
