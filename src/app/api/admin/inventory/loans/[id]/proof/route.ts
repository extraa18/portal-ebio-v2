import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { getLoanProofPathById } from "@/modules/inventory/service";
import { createReturnProofSignedUrl } from "@/modules/inventory/storage";

interface RouteContext {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/admin/inventory/loans/[id]/proof
 * Generates a short-lived signed URL (15 min) for viewing a private return proof photo.
 * Exclusively accessible to authenticated whitelisted admins (PRD 4.5 / DEC-009).
 */
export async function GET(_request: NextRequest, context: RouteContext) {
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

  const { id } = await context.params;
  const loanId = Number(id);
  if (!Number.isSafeInteger(loanId) || loanId <= 0) {
    return NextResponse.json({ ok: false, message: "ID pinjaman tidak valid." }, { status: 400 });
  }

  const proofPath = await getLoanProofPathById(loanId);
  if (!proofPath) {
    return NextResponse.json(
      { ok: false, message: "Foto bukti pengembalian belum ada atau sudah dibersihkan." },
      { status: 404 },
    );
  }

  const signedUrl = await createReturnProofSignedUrl(proofPath, 900);
  if (!signedUrl) {
    return NextResponse.json(
      { ok: false, message: "Gagal membuat tautan aman untuk foto bukti." },
      { status: 500 },
    );
  }

  return NextResponse.json(
    { ok: true, signedUrl, expiresInSeconds: 900 },
    { headers: { "Cache-Control": "no-store" } },
  );
}
