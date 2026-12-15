import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("F-50 — Documentation Integrity, HANDOVER UI Accuracy & Zero Duplicate DEC Headings", () => {
  const root = process.cwd();

  it("has zero duplicate DEC-XXX headings and corrected WCAG contrast ratios in DECISIONS.md", () => {
    const decisions = fs.readFileSync(path.join(root, "DECISIONS.md"), "utf-8");
    const headings = [...decisions.matchAll(/^### (DEC-\d+)\b/gm)].map((m) => m[1]!);

    expect(headings.length).toBeGreaterThanOrEqual(20);
    const duplicates = headings.filter((id, idx) => headings.indexOf(id) !== idx);
    expect(duplicates, `Duplicate DEC headings found: ${duplicates.join(", ")}`).toEqual([]);

    // Ensure old overstated contrast numbers are corrected
    expect(decisions).not.toContain("kontras `12.4:1`");
    expect(decisions).toContain("11,71:1");
  });

  it("fixes HANDOVER.md UI location of Tahan Data, documents 360px mobile menus, includes a Glossary, and stays Draft", () => {
    const handover = fs.readFileSync(path.join(root, "HANDOVER.md"), "utf-8");

    expect(handover).not.toContain("di bagian bawah detail tiket");
    expect(handover).toMatch(/bagian atas detail tiket/i);
    expect(handover).toMatch(/360px|layar HP/i);
    expect(handover).toMatch(/^##\s+.*Glosarium/m);
    expect(handover).toMatch(/Status dokumen:\*\*\s+\*\*Draft\*\*/);
  });

  it("does not leak internal PRD section labels in admin inventory UI", () => {
    const invUi = fs.readFileSync(
      path.join(root, "src/components/admin/inventory-manager.tsx"),
      "utf-8",
    );
    expect(invUi).not.toMatch(/PRD Bagian 11/i);
  });

  it("documents limited Preview user-testing procedure in HANDOVER.md (Vercel Auth toggle, test CP numbers, no push during test, dev DB checks)", () => {
    const handover = fs.readFileSync(path.join(root, "HANDOVER.md"), "utf-8");

    expect(handover).toMatch(/Membuka Preview Branch untuk Uji Terbatas/i);
    expect(handover).toMatch(/Vercel Authentication/i);
    expect(handover).toMatch(/nomor.*uji/i);
    expect(handover).toMatch(/Jangan\s+.*push`?\s+ke\s+branch/i);
    expect(handover).toMatch(/db:migrate.*db:rls.*db:verify/is);
    expect(handover).toMatch(/tidak perlu membuat proyek staging/i);
  });
});
