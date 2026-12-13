import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const [r = 0, g = 0, b = 0] = [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ].map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function walkTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTsxFiles(full));
    else if (entry.isFile() && entry.name.endsWith(".tsx")) out.push(full);
  }
  return out;
}

describe("F-55 — WCAG 2.1 contrast audit & #A17C00 (gold-600) non-text guard", () => {
  it("all semantic text/background token pairs meet WCAG AA (>= 4.5:1) and border-strong meets 1.4.11 (>= 3.0:1)", () => {
    const textPairs: Array<[string, string, string]> = [
      ["navy-700 on surface", "#104A7B", "#FFFFFF"],
      ["navy-900 on surface", "#092A47", "#FFFFFF"],
      ["gold-400 button with #131313 ink", "#F2CA13", "#131313"],
      ["gold-800 on gold-50 tint", "#6B5200", "#FEFCE8"],
      ["gold-800 on surface", "#6B5200", "#FFFFFF"],
      ["foreground-muted on warm paper", "#57554F", "#F8F7F4"],
      ["success-fg on success-bg", "#1D5E15", "#ECF8EA"],
      ["danger-fg on danger-bg", "#9B1435", "#FDF0F3"],
      ["destructive button with white ink", "#CE1F49", "#FFFFFF"],
    ];

    for (const [label, fg, bg] of textPairs) {
      expect(contrastRatio(fg, bg), `${label} must be >= 4.5:1`).toBeGreaterThanOrEqual(4.5);
    }

    // Confirm #A17C00 on #FFFFFF is below 4.5:1 (3.89:1) so it must never be used for normal text
    const gold600OnWhite = contrastRatio("#A17C00", "#FFFFFF");
    expect(gold600OnWhite).toBeLessThan(4.5);
    expect(gold600OnWhite).toBeGreaterThanOrEqual(3.0);

    // Non-text UI boundary contrast (WCAG 1.4.11 >= 3.0:1)
    expect(contrastRatio("#8C8980", "#FFFFFF")).toBeGreaterThanOrEqual(3.0);
  });

  it("no TSX component uses text-gold-600 or text-gold-500 (low contrast on light surfaces)", () => {
    const files = walkTsxFiles(path.resolve(process.cwd(), "src"));
    const violations: string[] = [];

    for (const file of files) {
      const src = fs.readFileSync(file, "utf8");
      const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
      if (/\btext-gold-(?:500|600)\b/.test(src)) {
        violations.push(rel);
      }
    }

    expect(
      violations,
      `Files using low-contrast text-gold-500/600: ${violations.join(", ")}`,
    ).toEqual([]);
  });

  it("globals.css and /dev/styleguide document accurate WCAG ratios and restrict gold-600 to non-text", () => {
    const globalsCss = fs.readFileSync(path.resolve(process.cwd(), "src/app/globals.css"), "utf8");
    const styleguide = fs.readFileSync(
      path.resolve(process.cwd(), "src/app/dev/styleguide/page.tsx"),
      "utf8",
    );

    expect(globalsCss).toMatch(/--gold-600:.*3\.89:1/i);
    // Styleguide must NOT overstate contrast ratios (F-55)
    expect(styleguide).not.toContain("15.1:1");
    expect(styleguide).not.toContain("12.4:1");
    expect(styleguide).not.toContain("7.6:1");
    expect(styleguide).toContain("14.6:1");
    expect(styleguide).toContain("11.7:1");
    expect(styleguide).toContain("7.2:1");
    expect(styleguide).toContain("3.89:1");
  });
});
