import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminApi } from "@/lib/auth/admin";
import { adminUpdateLoanStatus } from "@/modules/inventory/service";

const loanActionSchema = z.object({
  action: z.enum(["approve", "mark_returned", "cancel"]),
  note: z.string().trim().max(400).optional(),
});

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  let adminId: number;
  let adminName: string;
  try {
    const { admin } = await requireAdminApi();
    adminId = admin.id;
    adminName = admin.name;
  } catch (err) {
    const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
    const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
    return NextResponse.json(
      { ok: false, message: "Sesi admin tidak valid. Silakan masuk ulang." },
      { status },
    );
  }

  const { id } = await context.params;
  const loanId = Number(id);
  if (!Number.isSafeInteger(loanId) || loanId <= 0) {
    return NextResponse.json({ ok: false, message: "ID pinjaman tidak valid." }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = loanActionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, message: "Aksi pinjaman tidak valid." }, { status: 400 });
  }

  const outcome = await adminUpdateLoanStatus({
    loanId,
    action: parsed.data.action,
    adminId,
    adminName,
    note: parsed.data.note,
  });

  if (!outcome.ok) {
    return NextResponse.json({ ok: false, message: outcome.message }, { status: outcome.status });
  }

  const labelMap = {
    approve: `Pinjaman ${outcome.ticketCode} disetujui (Dipinjam).`,
    mark_returned: `Pinjaman ${outcome.ticketCode} ditandai Dikembalikan.`,
    cancel: `Pinjaman ${outcome.ticketCode} dibatalkan dan stok dikembalikan.`,
  } as const;

  return NextResponse.json({
    ok: true,
    ticketCode: outcome.ticketCode,
    newLoanStatus: outcome.newLoanStatus,
    message: labelMap[parsed.data.action],
  });
}
