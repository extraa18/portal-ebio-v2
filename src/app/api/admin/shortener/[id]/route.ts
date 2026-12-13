import { eq } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db";
import { links } from "@/db/schema";
import { requireAdminApi } from "@/lib/auth/admin";
import { getShortenerPolicy, invalidateShortlinkCache } from "@/modules/shortener/service";
import {
  updateShortlinkPayloadSchema,
  validateExpiresAt,
  validateTargetUrl,
} from "@/modules/shortener/validation";

function parseLinkId(rawId: string): number | null {
  const num = Number(rawId);
  if (!Number.isSafeInteger(num) || num <= 0) return null;
  return num;
}

/**
 * PATCH /api/admin/shortener/[id]
 * Updates target URL, title, expiration, or active state (explicit server admin guard).
 */
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminApi();
  } catch (err) {
    const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
    const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
    return NextResponse.json(
      { ok: false, message: "Sesi admin tidak valid. Silakan masuk ulang." },
      { status },
    );
  }

  const { id: rawId } = await context.params;
  const linkId = parseLinkId(rawId);
  if (!linkId) {
    return NextResponse.json({ ok: false, message: "ID tautan tidak valid." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Format data permintaan tidak valid." },
      { status: 400 },
    );
  }

  // Allow quick active-only toggle without resending full form
  if (
    typeof body === "object" &&
    body !== null &&
    Object.keys(body).length === 1 &&
    "active" in body &&
    typeof (body as { active?: unknown }).active === "boolean"
  ) {
    const db = getDb();
    const [updated] = await db
      .update(links)
      .set({ active: (body as { active: boolean }).active })
      .where(eq(links.id, linkId))
      .returning();

    if (!updated) {
      return NextResponse.json({ ok: false, message: "Tautan tidak ditemukan." }, { status: 404 });
    }

    invalidateShortlinkCache(updated.slug);
    return NextResponse.json({
      ok: true,
      link: {
        ...updated,
        expiresAt: updated.expiresAt ? updated.expiresAt.toISOString() : null,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    });
  }

  const parsed = updateShortlinkPayloadSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      { ok: false, message: issue?.message ?? "Data pembaruan tidak valid." },
      { status: 400 },
    );
  }

  const policy = await getShortenerPolicy(request.headers.get("host"));
  const urlCheck = validateTargetUrl(parsed.data.targetUrl, {
    blockedDomains: policy.blockedDomains,
    ownHosts: policy.ownHosts,
    allowedPunycodeDomains: policy.allowedPunycodeDomains,
  });
  if (!urlCheck.valid) {
    return NextResponse.json({ ok: false, message: urlCheck.message }, { status: 400 });
  }

  const expiryCheck = validateExpiresAt(parsed.data.expiresAt);
  if (!expiryCheck.valid) {
    return NextResponse.json({ ok: false, message: expiryCheck.message }, { status: 400 });
  }

  const db = getDb();
  const [updated] = await db
    .update(links)
    .set({
      targetUrl: urlCheck.url,
      title: parsed.data.title?.trim() || null,
      expiresAt: expiryCheck.date,
      ...(typeof parsed.data.active === "boolean" ? { active: parsed.data.active } : {}),
    })
    .where(eq(links.id, linkId))
    .returning();

  if (!updated) {
    return NextResponse.json({ ok: false, message: "Tautan tidak ditemukan." }, { status: 404 });
  }

  invalidateShortlinkCache(updated.slug);
  return NextResponse.json({
    ok: true,
    link: {
      ...updated,
      expiresAt: updated.expiresAt ? updated.expiresAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    },
  });
}

/**
 * DELETE /api/admin/shortener/[id]
 * Permanently deletes a shortlink and cascades its click analytics (explicit server admin guard).
 */
export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    await requireAdminApi();
  } catch (err) {
    const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
    const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
    return NextResponse.json(
      { ok: false, message: "Sesi admin tidak valid. Silakan masuk ulang." },
      { status },
    );
  }

  const { id: rawId } = await context.params;
  const linkId = parseLinkId(rawId);
  if (!linkId) {
    return NextResponse.json({ ok: false, message: "ID tautan tidak valid." }, { status: 400 });
  }

  const db = getDb();
  const [deleted] = await db
    .delete(links)
    .where(eq(links.id, linkId))
    .returning({ id: links.id, slug: links.slug });

  if (!deleted) {
    return NextResponse.json({ ok: false, message: "Tautan tidak ditemukan." }, { status: 404 });
  }

  invalidateShortlinkCache(deleted.slug);
  return NextResponse.json({ ok: true, deleted });
}
