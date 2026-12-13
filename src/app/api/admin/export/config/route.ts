import { asc, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { DEFAULT_SETTINGS } from "@/db/defaults";
import { links, settings } from "@/db/schema";
import { requireAdminApi } from "@/lib/auth/admin";
import { getTodayWibDateString } from "@/modules/forms/validators";

const EXPORTABLE_SETTING_KEYS = DEFAULT_SETTINGS.map((entry) => entry.key);

const SENSITIVE_KEY_PATTERN =
  /(token|secret|password|passwd|apikey|api_key|service_role|private_key|credential|authorization|cookie|jwt)/i;

const SENSITIVE_VALUE_PATTERNS = [
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}\b/, // JWT
  /\b\d{6,}:[A-Za-z0-9_-]{20,}\b/, // Telegram Bot Token
  /\bsb_secret_[A-Za-z0-9_-]+\b/i, // Supabase secret key
  /\bBearer\s+[A-Za-z0-9._-]{12,}\b/i, // Bearer auth token
  /\bpostgres(?:ql)?:\/\/[^\s"']+/i, // Database connection URI
] as const;

function containsSecretLikeValue(raw: string): boolean {
  return SENSITIVE_VALUE_PATTERNS.some((re) => re.test(raw));
}

function stripSecretsFromExportValue(value: unknown): unknown {
  if (typeof value === "string") {
    return containsSecretLikeValue(value) ? "[REDACTED]" : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripSecretsFromExportValue(item));
  }
  if (value && typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, nested] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        continue;
      }
      clean[key] = stripSecretsFromExportValue(nested);
    }
    return clean;
  }
  return value;
}

/**
 * GET /api/admin/export/config
 * Super-admin-only JSON backup of allowlisted portal settings & shortlinks (zero ticket PII,
 * zero tokens/keys/secrets — F-07).
 */
export async function GET() {
  try {
    await requireAdminApi({ superAdminOnly: true });
  } catch (err) {
    const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
    const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
    return NextResponse.json(
      { ok: false, message: "Hanya Admin Penuh yang dapat mengunduh cadangan konfigurasi." },
      { status },
    );
  }

  const db = getDb();
  const [settingRows, linkRows] = await Promise.all([
    db
      .select({
        key: settings.key,
        value: settings.value,
        description: settings.description,
        updatedAt: settings.updatedAt,
      })
      .from(settings)
      .where(inArray(settings.key, EXPORTABLE_SETTING_KEYS))
      .orderBy(asc(settings.key)),
    db
      .select({
        slug: links.slug,
        targetUrl: links.targetUrl,
        title: links.title,
        active: links.active,
        expiresAt: links.expiresAt,
        clickCount: links.clickCount,
        createdAt: links.createdAt,
        updatedAt: links.updatedAt,
      })
      .from(links)
      .orderBy(asc(links.slug)),
  ]);

  const payload = {
    exportVersion: 1,
    exportedAt: new Date().toISOString(),
    notes:
      "Cadangan konfigurasi Portal E-BIO v2 (pengaturan portal allowlist & seluruh shortlink). Tidak memuat PII tiket, token, maupun secret server.",
    settings: settingRows.map((s) => ({
      key: s.key,
      value: stripSecretsFromExportValue(s.value),
      description: s.description,
      updatedAt: s.updatedAt.toISOString(),
    })),
    shortlinks: linkRows.map((l) => ({
      slug: l.slug,
      targetUrl: l.targetUrl,
      title: l.title,
      active: l.active,
      expiresAt: l.expiresAt ? l.expiresAt.toISOString() : null,
      clickCount: l.clickCount,
      createdAt: l.createdAt.toISOString(),
      updatedAt: l.updatedAt.toISOString(),
    })),
  };

  const today = getTodayWibDateString();
  return new NextResponse(JSON.stringify(payload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="cadangan-konfigurasi-ebio-${today}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
