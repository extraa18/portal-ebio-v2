import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { queryAdminLoans } from "@/modules/inventory/service";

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
    return NextResponse.json(
      { ok: false, message: "Sesi admin tidak valid. Silakan masuk ulang." },
      { status },
    );
  }

  const sp = request.nextUrl.searchParams;
  const status = sp.get("status") ?? "all";
  const query = sp.get("q") ?? "";
  const limit = parsePositiveInt(sp.get("limit"), 80, 1, 500);
  const offset = parsePositiveInt(sp.get("offset"), 0, 0, 100_000);

  const result = await queryAdminLoans({ status, query, limit, offset });
  return NextResponse.json({
    ok: true,
    loans: result.items,
    totalCount: result.totalCount,
    limit: result.limit,
    offset: result.offset,
    truncated: result.truncated,
  });
}
