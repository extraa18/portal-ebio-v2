export const WIZARD_HISTORY_KEY = "__ebioWizardStep";

interface WizardHistoryMarker {
  service: string;
  step: number;
}

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

/**
 * Merges a lightweight wizard step marker into the browser history state
 * without wiping Next.js internal history fields (F-45).
 */
export function buildWizardHistoryState(
  existingState: unknown,
  service: string,
  step: number,
): Record<string, unknown> {
  const base = isObjectRecord(existingState) ? { ...existingState } : {};
  const marker: WizardHistoryMarker = { service, step };
  return {
    ...base,
    [WIZARD_HISTORY_KEY]: marker,
  };
}

/**
 * Reads the target wizard step from a `popstate` event's `state` object.
 * Returns `0` when returning to the initial wizard entry (no marker) or
 * when the marker belongs to a different service.
 */
export function resolveWizardStepFromHistoryState(
  historyState: unknown,
  service: string,
  maxStep: number,
): number {
  if (!isObjectRecord(historyState)) return 0;
  const rawMarker = historyState[WIZARD_HISTORY_KEY];
  if (!isObjectRecord(rawMarker)) return 0;
  if (rawMarker.service !== service) return 0;
  if (typeof rawMarker.step !== "number" || !Number.isInteger(rawMarker.step)) {
    return 0;
  }
  return Math.max(0, Math.min(rawMarker.step, maxStep));
}
