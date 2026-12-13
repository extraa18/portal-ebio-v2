import { describe, expect, it } from "vitest";
import { getSafeRedirectPath } from "./admin";

describe("F-01 — getSafeRedirectPath()", () => {
  it("rejects ASCII control characters (tab, CR, LF, NUL) and DEL bypasses", () => {
    const payloads = [
      "/\t/evil.com",
      "/\n/evil.com",
      "/\r/evil.com",
      "/\x00/evil.com",
      "/\x7f/evil.com",
      "/admin\t/evil.com",
      "/admin\r\nLocation: https://evil.com",
    ];

    for (const payload of payloads) {
      const safe = getSafeRedirectPath(payload, "/admin");
      expect(safe).toBe("/admin");
      expect(new URL(safe, "https://portal-ebio.test").origin).toBe("https://portal-ebio.test");
    }
  });

  it("rejects protocol-relative, backslash, percent-encoded control, and absolute URLs", () => {
    const payloads = [
      "//evil.com",
      "//evil.com/admin",
      "/\\evil.com",
      "/\\evil.com/admin",
      "/%09/evil.com",
      "/%0a/evil.com",
      "https://evil.com",
      "https://evil.com/admin",
      "http://evil.com/admin",
      "javascript:alert(1)",
      "evil.com/admin",
    ];

    for (const payload of payloads) {
      expect(getSafeRedirectPath(payload, "/admin")).toBe("/admin");
    }
  });

  it("rejects non-admin relative paths and prefix-collision paths", () => {
    expect(getSafeRedirectPath("/", "/admin")).toBe("/admin");
    expect(getSafeRedirectPath("/pendekkan", "/admin")).toBe("/admin");
    expect(getSafeRedirectPath("/admin-evil", "/admin")).toBe("/admin");
    expect(getSafeRedirectPath("/admin/../pendekkan", "/admin")).toBe("/admin");
    expect(getSafeRedirectPath(null, "/admin")).toBe("/admin");
    expect(getSafeRedirectPath(undefined, "/admin")).toBe("/admin");
    expect(getSafeRedirectPath("", "/admin")).toBe("/admin");
  });

  it("allows valid /admin paths with subroutes, query params, and hashes", () => {
    expect(getSafeRedirectPath("/admin")).toBe("/admin");
    expect(getSafeRedirectPath("/admin/tiket")).toBe("/admin/tiket");
    expect(getSafeRedirectPath("/admin/tiket/42")).toBe("/admin/tiket/42");
    expect(getSafeRedirectPath("/admin/tiket?status=baru&service=surat")).toBe(
      "/admin/tiket?status=baru&service=surat",
    );
    expect(getSafeRedirectPath("/admin/pengaturan#whitelist")).toBe("/admin/pengaturan#whitelist");
  });
});
