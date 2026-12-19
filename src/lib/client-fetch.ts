export const DEFAULT_FETCH_TIMEOUT_MS = 25_000;
export const UPLOAD_FETCH_TIMEOUT_MS = 45_000;

export interface FetchJsonOptions {
  timeoutMs?: number;
  fallbackErrorMessage?: string;
  networkErrorMessage?: string;
  timeoutErrorMessage?: string;
  fetchImpl?: typeof fetch;
}

export type FetchJsonResult<T> =
  | {
      ok: true;
      status: number;
      data: T;
    }
  | {
      ok: false;
      status: number;
      isNetworkError: boolean;
      isTimeout: boolean;
      message: string;
      data: T | null;
    };

function mapHttpStatusToMessage(status: number, fallback: string): string {
  if (status === 429) {
    return "Terlalu banyak permintaan. Tunggu sebentar lalu coba lagi.";
  }
  if (status >= 500) {
    return `Server sedang bermasalah (HTTP ${status}). Coba lagi beberapa saat lagi.`;
  }
  return fallback;
}

/**
 * Safe JSON fetch wrapper that guarantees no swallowed errors across offline,
 * network failures, request timeouts, HTTP 429, HTTP 5xx, and non-JSON HTML responses.
 */
export async function fetchJsonWithFeedback<
  T extends { ok?: boolean; message?: string } = { ok?: boolean; message?: string },
>(url: string, init?: RequestInit, options?: FetchJsonOptions): Promise<FetchJsonResult<T>> {
  const timeoutMs = options?.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const fallback = options?.fallbackErrorMessage ?? "Permintaan belum dapat diproses. Coba lagi.";
  const networkMsg =
    options?.networkErrorMessage ??
    "Koneksi terputus. Periksa jaringan internet kamu lalu coba lagi.";
  const timeoutMsg =
    options?.timeoutErrorMessage ??
    "Waktu tunggu server habis. Periksa koneksi atau coba ulangi beberapa saat lagi.";
  const fetchFn = options?.fetchImpl ?? fetch;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  // Respect an external abort signal if provided by the caller
  const externalSignal = init?.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener("abort", onExternalAbort, { once: true });
    }
  }

  try {
    const response = await fetchFn(url, {
      ...init,
      signal: controller.signal,
    });

    let data: T | null = null;
    try {
      data = (await response.json()) as T;
    } catch {
      data = null;
    }

    if (!response.ok || data?.ok === false) {
      const serverMessage =
        typeof data?.message === "string" && data.message.trim().length > 0
          ? data.message.trim()
          : null;
      return {
        ok: false,
        status: response.status,
        isNetworkError: false,
        isTimeout: false,
        message: serverMessage ?? mapHttpStatusToMessage(response.status, fallback),
        data,
      };
    }

    return {
      ok: true,
      status: response.status,
      data: (data ?? ({} as T)) as T,
    };
  } catch (err) {
    const isAbort =
      (err instanceof Error && err.name === "AbortError") ||
      (typeof err === "object" && err !== null && "name" in err && err.name === "AbortError");
    if (isAbort) {
      return {
        ok: false,
        status: 0,
        isNetworkError: false,
        isTimeout: true,
        message: timeoutMsg,
        data: null,
      };
    }

    return {
      ok: false,
      status: 0,
      isNetworkError: true,
      isTimeout: false,
      message: networkMsg,
      data: null,
    };
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}
