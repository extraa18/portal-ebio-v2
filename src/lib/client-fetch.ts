export const DEFAULT_FETCH_TIMEOUT_MS = 25_000;
export const UPLOAD_FETCH_TIMEOUT_MS = 45_000;
export const CREATE_FETCH_TIMEOUT_MS = 60_000;

export const CREATE_OFFLINE_BEFORE_SEND_MESSAGE =
  "Tidak ada koneksi. Pengajuan belum terkirim. Isi form tetap aman, coba lagi setelah tersambung.";
export const CREATE_UNCERTAIN_NETWORK_OR_TIMEOUT_MESSAGE =
  "Koneksi terputus. Pengajuan mungkin sudah masuk. Periksa grup atau tautan lacak sebelum mengirim ulang.";

export interface FetchJsonOptions {
  mode?: "default" | "create";
  timeoutMs?: number;
  fallbackErrorMessage?: string;
  networkErrorMessage?: string;
  timeoutErrorMessage?: string;
  offlineBeforeSendMessage?: string;
  isOnline?: () => boolean;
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
      isOfflineBeforeSend: boolean;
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

function defaultIsOnline(): boolean {
  if (typeof navigator === "undefined") return true;
  return navigator.onLine !== false;
}

/**
 * Safe JSON fetch wrapper that guarantees no swallowed errors across offline,
 * network failures, request timeouts, HTTP 429, HTTP 5xx, and non-JSON HTML responses.
 * In `mode: "create"`, distinguishes pre-send offline (`navigator.onLine === false`) from
 * post-send network/timeout failures whose server outcome is uncertain.
 */
export async function fetchJsonWithFeedback<
  T extends { ok?: boolean; message?: string } = { ok?: boolean; message?: string },
>(url: string, init?: RequestInit, options?: FetchJsonOptions): Promise<FetchJsonResult<T>> {
  const isCreateMode = options?.mode === "create";
  const timeoutMs =
    options?.timeoutMs ?? (isCreateMode ? CREATE_FETCH_TIMEOUT_MS : DEFAULT_FETCH_TIMEOUT_MS);
  const fallback = options?.fallbackErrorMessage ?? "Permintaan belum dapat diproses. Coba lagi.";
  const offlineBeforeSendMsg =
    options?.offlineBeforeSendMessage ?? CREATE_OFFLINE_BEFORE_SEND_MESSAGE;
  const networkMsg =
    options?.networkErrorMessage ??
    (isCreateMode
      ? CREATE_UNCERTAIN_NETWORK_OR_TIMEOUT_MESSAGE
      : "Koneksi terputus. Periksa jaringan internet kamu lalu coba lagi.");
  const timeoutMsg =
    options?.timeoutErrorMessage ??
    (isCreateMode
      ? CREATE_UNCERTAIN_NETWORK_OR_TIMEOUT_MESSAGE
      : "Waktu tunggu server habis. Periksa koneksi atau coba ulangi beberapa saat lagi.");
  const checkOnline = options?.isOnline ?? defaultIsOnline;
  const fetchFn = options?.fetchImpl ?? fetch;

  // Case (a): Confirmed offline before sending — request never leaves browser.
  if (isCreateMode && !checkOnline()) {
    return {
      ok: false,
      status: 0,
      isNetworkError: true,
      isOfflineBeforeSend: true,
      isTimeout: false,
      message: offlineBeforeSendMsg,
      data: null,
    };
  }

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
        isOfflineBeforeSend: false,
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
        isOfflineBeforeSend: false,
        isTimeout: true,
        message: timeoutMsg,
        data: null,
      };
    }

    return {
      ok: false,
      status: 0,
      isNetworkError: true,
      isOfflineBeforeSend: false,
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
