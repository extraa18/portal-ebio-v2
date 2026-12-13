import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buttonVariants } from "./button";

function walkTsxFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkTsxFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".tsx")) {
      results.push(full);
    }
  }
  return results;
}

describe("F-23 — WCAG 2.4.7 keyboard focus-visible indicators", () => {
  it("Button variants preserve visible focus-visible ring and outline for keyboard users", () => {
    const variants = [
      "default",
      "gold",
      "secondary",
      "outline",
      "ghost",
      "destructive",
      "link",
    ] as const;
    for (const variant of variants) {
      const classes = buttonVariants({ variant });
      expect(classes, `Button variant="${variant}" must define focus-visible ring`).toMatch(
        /focus-visible:ring-2/,
      );
      expect(classes, `Button variant="${variant}" must define focus-visible outline`).toMatch(
        /focus-visible:outline-2/,
      );
    }
  });

  it("every <label> wrapping an sr-only radio/checkbox/file <input> exposes has-[:focus-visible]", () => {
    const componentsDir = path.resolve(process.cwd(), "src/components");
    const files = walkTsxFiles(componentsDir);
    const violations: string[] = [];

    for (const file of files) {
      const src = fs.readFileSync(file, "utf8");
      const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
      // Find every <label ...> ... </label> block that contains an <input ... className="...sr-only...">
      const labelRegex = /<label\b([\s\S]*?)<\/label>/g;
      for (const match of src.matchAll(labelRegex)) {
        const block = match[0];
        const hasSrOnlyInput = /<input\b[\s\S]*?sr-only[\s\S]*?\/>/.test(block);
        if (!hasSrOnlyInput) continue;

        const inputStart = block.indexOf("<input");
        const headerPart = inputStart === -1 ? block : block.slice(0, inputStart);
        if (!headerPart.includes("has-[:focus-visible]")) {
          const line = src.slice(0, match.index ?? 0).split("\n").length;
          violations.push(`${rel}:${line}`);
        }
      }
    }

    expect(
      violations,
      `Labels wrapping sr-only inputs without has-[:focus-visible]: ${violations.join(", ")}`,
    ).toEqual([]);
  });

  it("interactive controls in src/components do not strip focus-visible with bare outline-none", () => {
    const componentsDir = path.resolve(process.cwd(), "src/components");
    const files = walkTsxFiles(componentsDir);
    const violations: string[] = [];

    for (const file of files) {
      const src = fs.readFileSync(file, "utf8");
      const rel = path.relative(process.cwd(), file).replace(/\\/g, "/");
      const lines = src.split("\n");
      lines.forEach((line, idx) => {
        if (!line.includes("outline-none")) return;
        // Allow programmatic focus targets (tabIndex={-1}) or lines that restore focus-visible
        const windowText = lines.slice(Math.max(0, idx - 8), idx + 3).join(" ");
        if (windowText.includes("tabIndex={-1}")) return;
        if (line.includes("focus-visible:")) return;
        violations.push(`${rel}:${idx + 1}`);
      });
    }

    expect(
      violations,
      `Interactive elements using outline-none without focus-visible: ${violations.join(", ")}`,
    ).toEqual([]);
  });
});
