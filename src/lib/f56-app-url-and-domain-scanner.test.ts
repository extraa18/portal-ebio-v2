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
  it("throws in production when NEXT_PUBLIC_APP_URL is missing or invalid, and falls back to localhost only in dev/test", () => {
    expect(() => getAppUrl({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: "" })).toThrow(
      /NEXT_PUBLIC_APP_URL/,
    );
    expect(() => getAppUrl({ NODE_ENV: "production" })).toThrow(/NEXT_PUBLIC_APP_URL/);
    expect(() =>
      getAppUrl({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: "not-a-valid-url" }),
    ).toThrow(/NEXT_PUBLIC_APP_URL/);
    expect(() =>
      getAppUrl({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: "javascript:alert(1)" }),
    ).toThrow(/NEXT_PUBLIC_APP_URL/);

    // Production with valid URL succeeds
    expect(
      getAppOrigin({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: "https://portal.contoh.org/" }),
    ).toBe("https://portal.contoh.org");
    expect(
      getAppHost({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: "https://portal.contoh.org/foo" }),
    ).toBe("portal.contoh.org");

    // Development & test fallback to http://localhost:3000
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
