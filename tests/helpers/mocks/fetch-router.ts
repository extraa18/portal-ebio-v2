import { createSupabaseStorageMock, type SupabaseStorageMockController } from "./storage";
import { createTelegramApiMock, type TelegramMockController } from "./telegram";

export interface FetchMockRouter {
  telegram: TelegramMockController;
  storage: SupabaseStorageMockController;
  install: () => void;
  restore: () => void;
  resetAll: () => void;
}

/**
 * Installs a single `globalThis.fetch` router combining both Telegram Bot API and
 * Supabase Storage mocks while blocking accidental real external network requests.
 */
export function createFetchMockRouter(): FetchMockRouter {
  const telegram = createTelegramApiMock();
  const storage = createSupabaseStorageMock();
  const originalFetch = globalThis.fetch;
  let installed = false;

  const mockedFetch: typeof fetch = async (input, init) => {
    const rawUrl =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    const url = new URL(rawUrl);

    const tgRes = telegram.handleFetch(url, init);
    if (tgRes) return tgRes;

    const storageRes = storage.handleFetch(url, init);
    if (storageRes) return storageRes;

    // Allow PostgREST mock ping if cron retention hits `<supabase>/rest/v1/...`
    const configuredSupabase = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
    if (
      configuredSupabase &&
      url.origin === new URL(configuredSupabase).origin &&
      url.pathname.startsWith("/rest/v1/")
    ) {
      return new Response(JSON.stringify([]), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (["127.0.0.1", "localhost", "::1"].includes(url.hostname)) {
      return originalFetch(input, init);
    }

    throw new Error(
      `[integration-test-guard] Blocked unmocked external fetch to ${url.origin}${url.pathname}`,
    );
  };

  return {
    telegram,
    storage,
    install: () => {
      if (!installed) {
        globalThis.fetch = mockedFetch;
        installed = true;
      }
    },
    restore: () => {
      if (installed) {
        globalThis.fetch = originalFetch;
        installed = false;
      }
    },
    resetAll: () => {
      telegram.reset();
      storage.reset();
    },
  };
}

export const testFetchMocks = createFetchMockRouter();
