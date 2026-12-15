import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/auth/admin";
import {
  deleteAdminAccount,
  telegramUserIdInputSchema,
  updateAdminAccount,
} from "@/modules/admin/service";

const patchAdminSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  role: z.enum(["admin", "operator"]).optional(),
  active: z.boolean().optional(),
  telegramUserId: telegramUserIdInputSchema,
});

interface RouteContext {
  params: Promise<{ id: string }>;
}

function authError(err: unknown) {
  const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
  if (code === "AUTH_SUPER_ADMIN_REQUIRED") {
    return NextResponse.json(
      { ok: false, message: "Hanya peran Admin yang dapat mengubah whitelist pengurus." },
      { status: 403 },
    );
  }
  const status = code === "AUTH_FORBIDDEN" ? 403 : 401;
  return NextResponse.json({ ok: false, message: "Sesi admin tidak valid." }, { status });
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  let actingAdminId: number;
  try {
    const { admin } = await requireAdminApi({ superAdminOnly: true });
    actingAdminId = admin.id;
  } catch (err) {
    return authError(err);
  }

  const { id } = await context.params;
  const targetId = Number(id);
  if (!Number.isSafeInteger(targetId) || targetId <= 0) {
    return NextResponse.json({ ok: false, message: "ID pengurus tidak valid." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = patchAdminSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message ?? "Input tidak valid." },
      { status: 400 },
    );
  }

  const outcome = await updateAdminAccount({
    targetId,
    actingAdminId,
    ...parsed.data,
  });

  if (!outcome.ok) {
    return NextResponse.json({ ok: false, message: outcome.message }, { status: outcome.status });
  }

  return NextResponse.json({
    ok: true,
    admin: outcome.admin,
    message: `Akun ${outcome.admin.name} berhasil diperbarui.`,
  });
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  let actingAdminId: number;
  try {
    const { admin } = await requireAdminApi({ superAdminOnly: true });
    actingAdminId = admin.id;
  } catch (err) {
    return authError(err);
  }

  const { id } = await context.params;
  const targetId = Number(id);
  if (!Number.isSafeInteger(targetId) || targetId <= 0) {
    return NextResponse.json({ ok: false, message: "ID pengurus tidak valid." }, { status: 400 });
  }

  const outcome = await deleteAdminAccount({ targetId, actingAdminId });
  if (!outcome.ok) {
    return NextResponse.json({ ok: false, message: outcome.message }, { status: outcome.status });
  }

  return NextResponse.json({ ok: true, message: "Pengurus berhasil dihapus dari whitelist." });
}
