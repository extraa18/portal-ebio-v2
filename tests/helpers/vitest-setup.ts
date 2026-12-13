import { afterAll, beforeEach, inject, vi } from "vitest";
import { clearTestSession, getCurrentTestUser } from "./auth";
import { closeTestDb } from "./db";
import { clearAfterCallbacks, enqueueAfterCallback } from "./http";
import { testFetchMocks } from "./mocks/fetch-router";

// Ensure worker process points strictly at the ephemeral test database from globalSetup
const providedDbUrl = inject("testDatabaseUrl");
if (providedDbUrl) {
  process.env.DATABASE_URL = providedDbUrl;
  process.env.DIRECT_URL = providedDbUrl;
}
process.env.NEXT_PUBLIC_APP_URL ??= "https://portal-ebio.test";
process.env.NEXT_PUBLIC_SUPABASE_URL ??= "https://staging-mock.supabase.test";
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??= "sb_publishable_test_key_local";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "sb_secret_test_service_role_key_local";
process.env.IP_HASH_SALT ??= "test_ip_hash_salt_at_least_32_characters_long";
process.env.CRON_SECRET ??= "test_cron_secret_at_least_32_characters_long";
process.env.TELEGRAM_BOT_TOKEN ??= "123456:TEST_BOT_TOKEN_MOCK";
process.env.TELEGRAM_WEBHOOK_SECRET ??= "test_telegram_webhook_secret_32_chars";
process.env.TURNSTILE_SECRET_KEY = "";
process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "";

// Disable Next.js cross-request caching in integration tests so DB mutations are always fresh
vi.mock("next/cache", () => ({
  unstable_cache: <T extends (...args: never[]) => unknown>(fn: T) => fn,
  revalidateTag: vi.fn(),
  revalidatePath: vi.fn(),
}));

// Keep real NextRequest/NextResponse while capturing `after(...)` callbacks cleanly outside Next HTTP runtime
vi.mock("next/server", async () => {
  const actual = await vi.importActual<typeof import("next/server")>("next/server");
  return {
    ...actual,
    after: (callback: () => void | Promise<void>) => {
      enqueueAfterCallback(callback);
    },
  };
});

// Substitute only the external Supabase Auth session cookie reader; real `public.admins` whitelist
// & `requireAdminApi({ superAdminOnly })` checks still run verbatim against ephemeral Postgres.
vi.mock("@/lib/supabase/server", () => ({
  createSupabaseServerClient: vi.fn(async () => ({
    auth: {
      getUser: async () => {
        const user = getCurrentTestUser();
        if (!user) {
          return { data: { user: null }, error: null };
        }
        return { data: { user }, error: null };
      },
      getClaims: async () => {
        const user = getCurrentTestUser();
        return {
          data: user ? { claims: { sub: user.id, email: user.email } } : null,
          error: null,
        };
      },
      signOut: async () => {
        clearTestSession();
        return { error: null };
      },
    },
  })),
}));

testFetchMocks.install();

beforeEach(() => {
  clearTestSession();
  clearAfterCallbacks();
  testFetchMocks.resetAll();
});

afterAll(async () => {
  testFetchMocks.restore();
  await closeTestDb();
});
