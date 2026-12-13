const DEV_FALLBACK_ORIGIN = "http://localhost:3000";

type EnvLike = Record<string, string | undefined>;

function parseValidatedHttpUrl(raw: string, varName: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(
      `${varName} tidak valid (harus berupa URL penuh dengan awalan https:// atau http://).`,
    );
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error(`${varName} harus menggunakan protokol https:// atau http://.`);
  }

  return parsed;
}

/**
 * Resolves the canonical portal URL from environment variables across all 3 environments (F-56):
 *
 * 1. **Explicit `NEXT_PUBLIC_APP_URL`:** Always preferred in any environment when set.
 * 2. **Vercel Preview (`VERCEL_ENV === "preview"`):** Falls back to `https://${VERCEL_URL}`
 *    when `NEXT_PUBLIC_APP_URL` is unset so Preview builds never fail on dynamic branch URLs.
 * 3. **Production (`NODE_ENV === "production"` outside Preview):** Throws immediately if
 *    `NEXT_PUBLIC_APP_URL` is empty or invalid so production never ships with a stale/missing domain.
 * 4. **Development / Test (`NODE_ENV !== "production"`):** Falls back to `http://localhost:3000`.
 */
export function getAppUrl(env: EnvLike = process.env): URL {
  const raw = env.NEXT_PUBLIC_APP_URL?.trim() ?? "";

  if (raw) {
    return parseValidatedHttpUrl(raw, "NEXT_PUBLIC_APP_URL");
  }

  if (env.VERCEL_ENV === "preview") {
    const vercelUrl = env.VERCEL_URL?.trim() ?? "";
    if (!vercelUrl) {
      throw new Error(
        "VERCEL_ENV=preview tetapi baik NEXT_PUBLIC_APP_URL maupun VERCEL_URL kosong (F-56).",
      );
    }
    const candidate = /^https?:\/\//i.test(vercelUrl) ? vercelUrl : `https://${vercelUrl}`;
    return parseValidatedHttpUrl(candidate, "VERCEL_URL");
  }

  if (env.NODE_ENV === "production") {
    throw new Error(
      "NEXT_PUBLIC_APP_URL wajib diisi saat build dan runtime produksi (F-56). Setel domain aktif portal pada environment variable.",
    );
  }

  return new URL(DEV_FALLBACK_ORIGIN);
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
