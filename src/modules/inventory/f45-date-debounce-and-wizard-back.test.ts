import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  createDebouncedDateRangeRunner,
  isCompleteValidLoanDate,
  isValidLoanDateRange,
} from "./date-range";
import {
  buildWizardHistoryState,
  resolveWizardStepFromHistoryState,
} from "@/components/forms/wizard-history";

describe("F-45 — Inventory date 4-digit year validation, debounce & Wizard Back navigation", () => {
  it("accepts only complete 4-digit year (2000-2099) real calendar dates", () => {
    expect(isCompleteValidLoanDate("2026-12-20")).toBe(true);
    expect(isCompleteValidLoanDate("2028-02-29")).toBe(true); // leap year

    // Partial / intermediate keystrokes while typing year in <input type="date">
    expect(isCompleteValidLoanDate("0002-12-20")).toBe(false);
    expect(isCompleteValidLoanDate("0020-12-20")).toBe(false);
    expect(isCompleteValidLoanDate("0202-12-20")).toBe(false);
    expect(isCompleteValidLoanDate("202-12-20")).toBe(false);
    expect(isCompleteValidLoanDate("212026-12-20")).toBe(false);
    expect(isCompleteValidLoanDate("9999-12-31")).toBe(false);
    expect(isCompleteValidLoanDate("2026-02-30")).toBe(false); // invalid calendar date
    expect(isCompleteValidLoanDate("")).toBe(false);
  });

  it("validates full date ranges and rejects inverted or incomplete ranges", () => {
    expect(isValidLoanDateRange("2026-12-20", "2026-12-22")).toBe(true);
    expect(isValidLoanDateRange("2026-12-20", "2026-12-20")).toBe(true);
    expect(isValidLoanDateRange("2026-12-22", "2026-12-20")).toBe(false);
    expect(isValidLoanDateRange("0002-12-20", "2026-12-22")).toBe(false);
    expect(isValidLoanDateRange("2026-12-20", "212026-12-22")).toBe(false);
  });

  it("debounces rapid date typing and fires only once after valid 4-digit year settles", () => {
    vi.useFakeTimers();
    try {
      const fetchSpy = vi.fn();
      const runner = createDebouncedDateRangeRunner(fetchSpy, 350);

      // Simulate typing 2 -> 20 -> 202 -> 2026 rapidly
      runner.schedule("0002-12-20", "2026-12-22");
      vi.advanceTimersByTime(100);
      runner.schedule("0020-12-20", "2026-12-22");
      vi.advanceTimersByTime(100);
      runner.schedule("0202-12-20", "2026-12-22");
      vi.advanceTimersByTime(400);
      // Invalid intermediate years must NEVER trigger API calls even after debounce window
      expect(fetchSpy).not.toHaveBeenCalled();

      // Now user finishes valid 4-digit years and tweaks due date quickly
      runner.schedule("2026-12-20", "2026-12-21");
      vi.advanceTimersByTime(150);
      runner.schedule("2026-12-20", "2026-12-22");
      vi.advanceTimersByTime(349);
      expect(fetchSpy).not.toHaveBeenCalled();

      vi.advanceTimersByTime(1);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(fetchSpy).toHaveBeenCalledWith("2026-12-20", "2026-12-22", expect.any(AbortSignal));

      runner.cancel();
    } finally {
      vi.useRealTimers();
    }
  });

  it("resolves wizard step cleanly from browser popstate history state", () => {
    const step1State = buildWizardHistoryState({ existing: true }, "surat", 1);
    const step2State = buildWizardHistoryState(step1State, "surat", 2);

    expect(resolveWizardStepFromHistoryState(step2State, "surat", 2)).toBe(2);
    expect(resolveWizardStepFromHistoryState(step1State, "surat", 2)).toBe(1);
    // Returning to initial entry without wizard marker restores Step 0
    expect(resolveWizardStepFromHistoryState(null, "surat", 2)).toBe(0);
    expect(resolveWizardStepFromHistoryState({}, "surat", 2)).toBe(0);
    // Different service state does not leak into current service
    expect(resolveWizardStepFromHistoryState(step2State, "desain", 2)).toBe(0);
    // Clamps out-of-range step safely
    const overflowState = buildWizardHistoryState(null, "surat", 99);
    expect(resolveWizardStepFromHistoryState(overflowState, "surat", 2)).toBe(2);
  });

  it("wires InventoryPortal to debounced date runner and FormWizard to popstate history", () => {
    const inventorySrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/inventory/inventory-portal.tsx"),
      "utf8",
    );
    const wizardSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/forms/form-wizard.tsx"),
      "utf8",
    );

    expect(inventorySrc).toContain("createDebouncedDateRangeRunner");
    expect(inventorySrc).toContain("isCompleteValidLoanDate");
    expect(inventorySrc).toContain('max="2099-12-31"');

    expect(wizardSrc).toContain("popstate");
    expect(wizardSrc).toContain("buildWizardHistoryState");
    expect(wizardSrc).toContain("resolveWizardStepFromHistoryState");
  });
});
