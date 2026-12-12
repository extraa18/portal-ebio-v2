import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/auth/admin";
import { getAdminTicketDetail, updateAdminTicket } from "@/modules/admin/service";

const patchTicketSchema = z.object({
  status: z.enum(["baru", "diproses", "selesai", "ditolak", "dibatalkan"]).optional(),
  assignToSelf: z.boolean().optional(),
  retainPermanently: z.boolean().optional(),
  note: z.string().trim().max(600).optional(),
  isPublicNote: z.boolean().optional(),
});

interface RouteContext {
  params: Promise<{ id: string }>;
}

function authError(err: unknown) {
  const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
  const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
  return NextResponse.json({ ok: false, message: "Sesi admin tidak valid." }, { status });
}

export async function GET(_request: NextRequest, context: RouteContext) {
  try {
    await requireAdminApi();
  } catch (err) {
    return authError(err);
  }

  const { id } = await context.params;
  const ticketId = Number(id);
  if (!Number.isSafeInteger(ticketId) || ticketId <= 0) {
    return NextResponse.json({ ok: false, message: "ID tiket tidak valid." }, { status: 400 });
  }

  const detail = await getAdminTicketDetail(ticketId);
  if (!detail) {
    return NextResponse.json({ ok: false, message: "Tiket tidak ditemukan." }, { status: 404 });
  }

  return NextResponse.json({ ok: true, detail });
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  let admin;
  try {
    const auth = await requireAdminApi();
    admin = auth.admin;
  } catch (err) {
    return authError(err);
  }

  const { id } = await context.params;
  const ticketId = Number(id);
  if (!Number.isSafeInteger(ticketId) || ticketId <= 0) {
    return NextResponse.json({ ok: false, message: "ID tiket tidak valid." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = patchTicketSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message ?? "Input tidak valid." },
      { status: 400 },
    );
  }

  const outcome = await updateAdminTicket({
    ticketId,
    admin,
    ...parsed.data,
  });

  if (!outcome.ok) {
    return NextResponse.json({ ok: false, message: outcome.message }, { status: outcome.status });
  }

  return NextResponse.json({
    ok: true,
    detail: outcome.detail,
    message: `Tiket ${outcome.detail.code} berhasil diperbarui.`,
  });
}
