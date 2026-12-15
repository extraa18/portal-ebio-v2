import { beforeEach, describe, expect, it } from "vitest";
import { POST as postSignout } from "@/app/auth/signout/route";
import { asAdmin, getCurrentTestUser } from "../helpers/auth";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

describe("F-28 — Reject cross-origin POST /auth/signout (Origin / Sec-Fetch-Site CSRF guard)", () => {
  beforeEach(() => {
    asAdmin();
  });

  it("rejects cross-origin POST /auth/signout with 403 without signing out or sending Clear-Site-Data", async () => {
    const cases: Array<{ label: string; headers: Record<string, string> }> = [
      {
        label: "evil Origin + cross-site Sec-Fetch-Site",
        headers: {
          origin: "https://evil.example",
          "sec-fetch-site": "cross-site",
        },
      },
      {
        label: "evil Origin only",
        headers: {
          origin: "https://attacker.example",
        },
      },
      {
        label: "null Origin (sandboxed iframe)",
        headers: {
          origin: "null",
          "sec-fetch-site": "cross-site",
        },
      },
      {
        label: "same-site subdomain Sec-Fetch-Site",
        headers: {
          origin: "https://sub.portal.ebio.test",
          "sec-fetch-site": "same-site",
        },
      },
      {
        label: "cross-site Sec-Fetch-Site even without Origin",
        headers: {
          "sec-fetch-site": "cross-site",
        },
      },
      {
        label: "missing Origin, Referer, and Sec-Fetch-Site (fail closed)",
        headers: {},
      },
    ];

    for (const tc of cases) {
      asAdmin();
      const res = await invokeRouteHandler(
        postSignout,
        createNextRequest("/auth/signout", {
          method: "POST",
          headers: tc.headers,
        }),
      );

      expect(res.status, `${tc.label} must be rejected with 403`).toBe(403);
      expect(res.headers.get("clear-site-data"), `${tc.label} must not clear site data`).toBeNull();
      expect(
        getCurrentTestUser(),
        `${tc.label} must NOT sign out active admin session`,
      ).not.toBeNull();
    }
  });

  it("allows same-origin POST /auth/signout, clears session, and redirects 303 with Clear-Site-Data", async () => {
    const probe = createNextRequest("/auth/signout", { method: "POST" });
    const sameOrigin = new URL(probe.url).origin;
    const req = createNextRequest("/auth/signout", {
      method: "POST",
      headers: {
        origin: sameOrigin,
        "sec-fetch-site": "same-origin",
      },
    });
    const res = await invokeRouteHandler(postSignout, req);

    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toContain("/admin/login?signed_out=1");
    expect(res.headers.get("clear-site-data")).toContain("cookies");
    expect(getCurrentTestUser()).toBeNull();
  });
});
