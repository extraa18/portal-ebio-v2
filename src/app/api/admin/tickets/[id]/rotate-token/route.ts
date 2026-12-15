import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { logSafeError } from "@/lib/safe-log";
import { rotateTicketPublicToken } from "@/modules/admin/service";

interface RouteContext {
  params: Promise<{ id: string }>;
}

function authError(err: unknown) {
  const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
  const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
  return NextResponse.json(
    {
      ok: false,
      message:
        code === "AUTH_SUPER_ADMIN_REQUIRED"
          ? "Hanya Admin Penuh yang dapat membuat tautan lacak baru."
          : "Sesi admin tidak valid.",
    },
    { status },
  );
}

export async function POST(_request: NextRequest, context: RouteContext) {
  let admin;
  try {
    const auth = await requireAdminApi({ superAdminOnly: true });
    admin = auth.admin;
  } catch (err) {
    return authError(err);
  }

  const { id } = await context.params;
  const ticketId = Number(id);
  if (!Number.isSafeInteger(ticketId) || ticketId <= 0) {
    return NextResponse.json({ ok: false, message: "ID tiket tidak valid." }, { status: 400 });
  }

  try {
    const outcome = await rotateTicketPublicToken({ ticketId, admin });
    if (!outcome.ok) {
      return NextResponse.json(
        { ok: false, message: outcome.message },
        { status: outcome.status, headers: { "Cache-Control": "no-store" } },
      );
    }

    return NextResponse.json(
      {
        ok: true,
        detail: outcome.detail,
        message: `Tautan lacak baru untuk tiket ${outcome.detail.code} berhasil dibuat. Tautan lama tidak lagi berlaku.`,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    logSafeError("[POST /api/admin/tickets/[id]/rotate-token] Failed to rotate token:", err);
    return NextResponse.json(
      { ok: false, message: "Gagal memperbarui tautan lacak saat ini. Coba lagi sebentar." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
