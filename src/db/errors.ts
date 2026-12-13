/**
 * Extracts a PostgreSQL SQLSTATE code (e.g. `23505` unique violation, `23503` FK violation)
 * from either a raw driver error (`postgres.js`) or a Drizzle ORM `DrizzleQueryError` that
 * stores the underlying driver error inside `.cause` (F-27).
 */
export function getPgErrorCode(error: unknown): string | null {
  let current: unknown = error;
  for (let depth = 0; depth < 6 && current && typeof current === "object"; depth++) {
    if ("code" in current && typeof (current as { code?: unknown }).code === "string") {
      const code = (current as { code: string }).code.trim();
      if (code) return code;
    }
    current = "cause" in current ? (current as { cause?: unknown }).cause : null;
  }
  return null;
}
