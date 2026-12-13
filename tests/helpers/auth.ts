import type { User } from "@supabase/supabase-js";

export interface TestAuthIdentity {
  userId: string;
  email: string;
  name: string;
}

export const TEST_ADMIN: TestAuthIdentity = {
  userId: "11111111-1111-4111-8111-111111111111",
  email: "admin@ebio.test",
  name: "Admin Uji E-BIO",
};

export const TEST_OPERATOR: TestAuthIdentity = {
  userId: "22222222-2222-4222-8222-222222222222",
  email: "operator@ebio.test",
  name: "Operator Uji E-BIO",
};

export const TEST_OUTSIDER: TestAuthIdentity = {
  userId: "33333333-3333-4333-8333-333333333333",
  email: "outsider@example.test",
  name: "Pengguna Non-Whitelist",
};

let activeSession: TestAuthIdentity | null = null;

/**
 * Sets the fake authenticated Supabase Auth user for subsequent Route Handler /
 * `requireAdminApi()` calls without going through Google OAuth.
 *
 * NOTE: This does NOT bypass `public.admins` whitelist or `superAdminOnly` checks —
 * `getAuthenticatedAdmin()` still queries the real test PostgreSQL database.
 */
export function setTestSession(identity: Partial<TestAuthIdentity> & { email: string }): void {
  activeSession = {
    userId: identity.userId ?? "99999999-9999-4999-8999-999999999999",
    email: identity.email.trim().toLowerCase(),
    name: identity.name ?? "Test User",
  };
}

export function clearTestSession(): void {
  activeSession = null;
}

export function asAdmin(email = TEST_ADMIN.email): void {
  setTestSession({
    userId: TEST_ADMIN.userId,
    email,
    name: TEST_ADMIN.name,
  });
}

export function asOperator(email = TEST_OPERATOR.email): void {
  setTestSession({
    userId: TEST_OPERATOR.userId,
    email,
    name: TEST_OPERATOR.name,
  });
}

export function asNonWhitelisted(email = TEST_OUTSIDER.email): void {
  setTestSession({
    userId: TEST_OUTSIDER.userId,
    email,
    name: TEST_OUTSIDER.name,
  });
}

export async function withTestSession<T>(
  identity: (Partial<TestAuthIdentity> & { email: string }) | null,
  fn: () => Promise<T>,
): Promise<T> {
  const prev = activeSession;
  if (identity) {
    setTestSession(identity);
  } else {
    clearTestSession();
  }
  try {
    return await fn();
  } finally {
    activeSession = prev;
  }
}

export function getCurrentTestUser(): User | null {
  if (!activeSession) return null;
  return {
    id: activeSession.userId,
    app_metadata: { provider: "google", providers: ["google"] },
    user_metadata: { full_name: activeSession.name, email: activeSession.email },
    aud: "authenticated",
    email: activeSession.email,
    created_at: "2026-12-01T00:00:00.000Z",
  } as User;
}
