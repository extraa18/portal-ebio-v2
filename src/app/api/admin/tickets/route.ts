import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { queryAdminTickets } from "@/modules/admin/service";

function parsePositiveInt(raw: string | null, fallback: number, min: number, max: number): number {
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

export async function GET(request: NextRequest) {
  try {
    await requireAdminApi();
  } catch (err) {
    const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
    const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
    return NextResponse.json({ ok: false, message: "Sesi admin tidak valid." }, { status });
  }

  const sp = request.nextUrl.searchParams;
  const limit = parsePositiveInt(sp.get("limit"), 200, 1, 500);
  const offset = parsePositiveInt(sp.get("offset"), 0, 0, 100_000);

  const result = await queryAdminTickets({
    service: sp.get("service") ?? undefined,
    status: sp.get("status") ?? undefined,
    department: sp.get("department") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
    q: sp.get("q") ?? undefined,
    limit,
    offset,
  });

  return NextResponse.json({
    ok: true,
    tickets: result.items,
    totalCount: result.totalCount,
    limit: result.limit,
    offset: result.offset,
    truncated: result.truncated,
  });
}
