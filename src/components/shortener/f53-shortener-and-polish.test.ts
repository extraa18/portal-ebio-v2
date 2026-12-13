import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

describe("F-53 — Shortener Label Kegiatan, logo preload removal, x-powered-by off, Indonesian micro-labels", () => {
  it("disables the X-Powered-By header in next.config.ts", () => {
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it("removes priority preload prop from tiny header logos to prevent unused-preload warnings", () => {
    const siteHeader = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/layout/site-header.tsx"),
      "utf8",
    );
    const medfoHeader = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/forms/medfo-studio-header.tsx"),
      "utf8",
    );
    expect(siteHeader).not.toMatch(/\bpriority\b/);
    expect(medfoHeader).not.toMatch(/\bpriority\b/);
  });

  it("renders Label Kegiatan (title) in both the active shortener result card and recent links list", () => {
    const workbench = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/shortener/shortener-workbench.tsx"),
      "utf8",
    );
    expect(workbench).toContain("activeResult.title");
    expect(workbench).toContain("item.title");
  });

  it("translates English UI micro-labels to Indonesian", () => {
    const filesToCheck = [
      "src/app/(admin-auth)/admin/login/page.tsx",
      "src/app/pendekkan/page.tsx",
      "src/components/home/landing-hub.tsx",
      "src/components/shortener/shortener-workbench.tsx",
      "src/components/admin/shortener-manager.tsx",
    ];

    for (const rel of filesToCheck) {
      const content = fs.readFileSync(path.resolve(process.cwd(), rel), "utf8");
      expect(content, `${rel} must not contain WHITELIST ONLY`).not.toContain("WHITELIST ONLY");
      expect(content, `${rel} must not contain URL Shortener`).not.toContain("URL Shortener");
      expect(content, `${rel} must not contain Custom Alias`).not.toContain("Custom Alias");
    }
  });
});
