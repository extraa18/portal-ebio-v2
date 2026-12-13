const DEV_FALLBACK_ORIGIN = "http://localhost:3000";

type EnvLike = Record<string, string | undefined>;

/**
 * Resolves the canonical portal URL from `NEXT_PUBLIC_APP_URL` (F-56).
 *
 * - In production builds and production runtime (`NODE_ENV === "production"`),
 *   throws immediately when `NEXT_PUBLIC_APP_URL` is missing or invalid so
 *   deployments never ship with a stale hardcoded domain.
 * - Falls back to `http://localhost:3000` ONLY in development and test.
 */
export function getAppUrl(env: EnvLike = process.env): URL {
  const raw = env.NEXT_PUBLIC_APP_URL?.trim() ?? "";

  if (!raw) {
    if (env.NODE_ENV === "production") {
      throw new Error(
        "NEXT_PUBLIC_APP_URL wajib diisi saat build dan runtime produksi (F-56). Setel domain aktif portal pada environment variable.",
      );
    }
    return new URL(DEV_FALLBACK_ORIGIN);
  }

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(
      "NEXT_PUBLIC_APP_URL tidak valid (harus berupa URL penuh dengan awalan https:// atau http://).",
    );
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("NEXT_PUBLIC_APP_URL harus menggunakan protokol https:// atau http://.");
  }

  return parsed;
}

/**
 * Returns the canonical portal origin without trailing slash (e.g. `https://portal.contoh.id`).
 */
export function getAppOrigin(env: EnvLike = process.env): string {
  return getAppUrl(env).origin;
}

/**
 * Returns the canonical portal host (`hostname[:port]`) for UI examples and footer labels.
 */
export function getAppHost(env: EnvLike = process.env): string {
  return getAppUrl(env).host;
}
