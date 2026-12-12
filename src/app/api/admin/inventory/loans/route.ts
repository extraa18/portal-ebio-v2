import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { listAdminLoans } from "@/modules/inventory/service";

export async function GET(request: NextRequest) {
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

  const status = request.nextUrl.searchParams.get("status") ?? "all";
  const query = request.nextUrl.searchParams.get("q") ?? "";
  const loans = await listAdminLoans({ status, query, limit: 80 });
  return NextResponse.json({ ok: true, loans });
}
