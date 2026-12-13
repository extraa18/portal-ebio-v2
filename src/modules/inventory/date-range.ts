const STRICT_4DIGIT_ISO_DATE_RE = /^(20\d{2})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/**
 * Validates that a date string is a complete 4-digit year (2000-2099) real
 * Gregorian calendar date (`YYYY-MM-DD`). Rejects intermediate keystrokes such
 * as `0002-12-20` or `212026-12-20` emitted by `<input type="date">` while typing (F-45).
 */
export function isCompleteValidLoanDate(dateStr: string): boolean {
  const match = STRICT_4DIGIT_ISO_DATE_RE.exec(dateStr.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day;
}

/**
 * Returns true only when both borrow and due dates are complete 4-digit year
 * calendar dates and `dueDate >= borrowDate`.
 */
export function isValidLoanDateRange(borrowDate: string, dueDate: string): boolean {
  if (!isCompleteValidLoanDate(borrowDate) || !isCompleteValidLoanDate(dueDate)) {
    return false;
  }
  return dueDate >= borrowDate;
}

export interface DebouncedDateRangeRunner {
  schedule: (borrowDate: string, dueDate: string) => void;
  cancel: () => void;
}

/**
 * Debounces inventory availability lookups and aborts in-flight requests so
 * typing a date never fires per-keystroke or invalid-year requests (F-45).
 */
export function createDebouncedDateRangeRunner(
  onFetch: (borrowDate: string, dueDate: string, signal: AbortSignal) => void | Promise<void>,
  delayMs: number = 350,
): DebouncedDateRangeRunner {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let activeController: AbortController | null = null;

  function cancel() {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (activeController) {
      activeController.abort();
      activeController = null;
    }
  }

  function schedule(borrowDate: string, dueDate: string) {
    cancel();
    if (!isValidLoanDateRange(borrowDate, dueDate)) {
      return;
    }
    timer = setTimeout(() => {
      timer = null;
      const controller = new AbortController();
      activeController = controller;
      void onFetch(borrowDate, dueDate, controller.signal);
    }, delayMs);
  }

  return { schedule, cancel };
}
