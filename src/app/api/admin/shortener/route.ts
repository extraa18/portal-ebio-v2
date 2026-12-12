import { NextResponse, type NextRequest } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { createShortlink } from "@/modules/shortener/service";
import { createShortlinkPayloadSchema } from "@/modules/shortener/validation";

/**
 * POST /api/admin/shortener
 * Protected admin endpoint for creating shortlinks attributed to the signed-in admin.
 */
export async function POST(request: NextRequest) {
  let adminId: number;
  try {
    const { admin } = await requireAdminApi();
    adminId = admin.id;
  } catch (err) {
    const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
    const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
    return NextResponse.json(
      { ok: false, message: "Sesi admin tidak valid. Silakan masuk ulang." },
      { status },
    );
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

  const parsed = createShortlinkPayloadSchema.safeParse(body);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return NextResponse.json(
      {
        ok: false,
        field: issue?.path[0] ? String(issue.path[0]) : undefined,
        message: issue?.message ?? "Input tidak valid.",
      },
      { status: 400 },
    );
  }

  const result = await createShortlink({
    targetUrl: parsed.data.targetUrl,
    customSlug: parsed.data.customSlug || undefined,
    title: parsed.data.title || undefined,
    expiresAt: parsed.data.expiresAt ?? null,
    createdByAdminId: adminId,
    requestHost: request.headers.get("host"),
  });

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, field: result.field, message: result.message },
      { status: result.status },
    );
  }

  return NextResponse.json(
    {
      ok: true,
      link: {
        ...result.link,
        expiresAt: result.link.expiresAt ? result.link.expiresAt.toISOString() : null,
        createdAt: result.link.createdAt.toISOString(),
        updatedAt: result.link.updatedAt.toISOString(),
      },
    },
    { status: 201 },
  );
}
