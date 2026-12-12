import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { listAdminTickets } from "@/modules/admin/service";

export async function GET(request: NextRequest) {
  try {
    await requireAdminApi();
  } catch (err) {
    const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
    const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
    return NextResponse.json({ ok: false, message: "Sesi admin tidak valid." }, { status });
  }

  const sp = request.nextUrl.searchParams;
  const tickets = await listAdminTickets({
    service: sp.get("service") ?? undefined,
    status: sp.get("status") ?? undefined,
    department: sp.get("department") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
    q: sp.get("q") ?? undefined,
    limit: 200,
  });

  return NextResponse.json({ ok: true, tickets });
}
