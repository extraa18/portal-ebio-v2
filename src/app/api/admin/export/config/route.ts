import { asc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { links, settings } from "@/db/schema";
import { requireAdminApi } from "@/lib/auth/admin";
import { getTodayWibDateString } from "@/modules/forms/validators";

/**
 * GET /api/admin/export/config
 * Super-admin-only JSON backup of portal settings & shortlinks (zero ticket PII, zero secrets — F-07).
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
      "Cadangan konfigurasi Portal E-BIO v2 (pengaturan portal & seluruh shortlink). Tidak memuat PII tiket maupun secret server.",
    settings: settingRows.map((s) => ({
      key: s.key,
      value: s.value,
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
