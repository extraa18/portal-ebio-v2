import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getAppHost, getAppOrigin, getAppUrl } from "./app-url";

function walkSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkSourceFiles(full));
    else if (
      entry.isFile() &&
      (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) &&
      !entry.name.endsWith(".test.ts") &&
      !entry.name.endsWith(".test.tsx")
    ) {
      out.push(full);
    }
  }
  return out;
}

describe("F-56 — Centralized NEXT_PUBLIC_APP_URL helper, zero hardcoded domains, and design-source isolation", () => {
  it("handles all 3 environments: strict production, Vercel preview fallback to https://VERCEL_URL, and dev/test localhost", () => {
    // 1. Production: MUST fail if NEXT_PUBLIC_APP_URL is missing/invalid (even when VERCEL_URL is present)
    expect(() => getAppUrl({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: "" })).toThrow(
      /NEXT_PUBLIC_APP_URL/,
    );
    expect(() => getAppUrl({ NODE_ENV: "production" })).toThrow(/NEXT_PUBLIC_APP_URL/);
    expect(() =>
      getAppUrl({
        NODE_ENV: "production",
        VERCEL_ENV: "production",
        VERCEL_URL: "portal-ebio-prod-abc.vercel.app",
        NEXT_PUBLIC_APP_URL: "",
      }),
    ).toThrow(/NEXT_PUBLIC_APP_URL/);
    expect(() =>
      getAppUrl({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: "not-a-valid-url" }),
    ).toThrow(/NEXT_PUBLIC_APP_URL/);
    expect(() =>
      getAppUrl({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: "javascript:alert(1)" }),
    ).toThrow(/NEXT_PUBLIC_APP_URL/);

    // Production with valid NEXT_PUBLIC_APP_URL succeeds
    expect(
      getAppOrigin({
        NODE_ENV: "production",
        VERCEL_ENV: "production",
        NEXT_PUBLIC_APP_URL: "https://portal.contoh.org/",
      }),
    ).toBe("https://portal.contoh.org");
    expect(
      getAppHost({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: "https://portal.contoh.org/foo" }),
    ).toBe("portal.contoh.org");

    // 2. Vercel Preview (`VERCEL_ENV=preview`, where Vercel sets NODE_ENV=production):
    //    Falls back cleanly to `https://${VERCEL_URL}` when NEXT_PUBLIC_APP_URL is unset
    expect(
      getAppOrigin({
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
        VERCEL_URL: "portal-ebio-v2-git-fix-audit-fase2-team.vercel.app",
        NEXT_PUBLIC_APP_URL: "",
      }),
    ).toBe("https://portal-ebio-v2-git-fix-audit-fase2-team.vercel.app");
    expect(
      getAppHost({
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
        VERCEL_URL: "portal-ebio-v2-git-fix-audit-fase2-team.vercel.app",
      }),
    ).toBe("portal-ebio-v2-git-fix-audit-fase2-team.vercel.app");
    // Explicit NEXT_PUBLIC_APP_URL in Preview still takes precedence over VERCEL_URL
    expect(
      getAppOrigin({
        NODE_ENV: "production",
        VERCEL_ENV: "preview",
        VERCEL_URL: "ephemeral.vercel.app",
        NEXT_PUBLIC_APP_URL: "https://staging.contoh.org/",
      }),
    ).toBe("https://staging.contoh.org");
    // Preview without BOTH NEXT_PUBLIC_APP_URL and VERCEL_URL still fails clearly
    expect(() =>
      getAppUrl({ NODE_ENV: "production", VERCEL_ENV: "preview", NEXT_PUBLIC_APP_URL: "" }),
    ).toThrow(/VERCEL_URL|NEXT_PUBLIC_APP_URL/);

    // 3. Development & test: fallback to http://localhost:3000
    expect(getAppOrigin({ NODE_ENV: "development", NEXT_PUBLIC_APP_URL: "" })).toBe(
      "http://localhost:3000",
    );
    expect(getAppHost({ NODE_ENV: "test", NEXT_PUBLIC_APP_URL: "" })).toBe("localhost:3000");
  });

  it("contains zero hardcoded deployment domains (portal-ebio-v2.vercel.app or ebio.my.id) in non-test src/ files", () => {
    const files = walkSourceFiles(path.resolve(process.cwd(), "src"));
    const violations: string[] = [];

    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
      if (/portal-ebio-v2\.vercel\.app|ebio\.my\.id/i.test(content)) {
        violations.push(rel);
      }
    }

    expect(
      violations,
      `Hardcoded domain found in non-test source files: ${violations.join(", ")}`,
    ).toEqual([]);
  });

  it("moves raw Adobe Illustrator source file out of public/ into design-source/ without deleting it", () => {
    const publicAiPath = path.resolve(process.cwd(), "public/assets/logo ebio/logo ebio.ai");
    const designSourceAiPath = path.resolve(process.cwd(), "design-source/logo ebio.ai");

    expect(fs.existsSync(publicAiPath), "logo ebio.ai must NOT remain inside public/").toBe(false);
    expect(
      fs.existsSync(designSourceAiPath),
      "logo ebio.ai must be preserved inside design-source/",
    ).toBe(true);
    expect(fs.statSync(designSourceAiPath).size).toBeGreaterThan(0);
  });
});
