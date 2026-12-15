import { NextRequest, NextResponse } from "next/server";
import { logSafeError } from "@/lib/safe-log";
import { listPublicLoans } from "@/modules/inventory/service";

export async function GET(request: NextRequest) {
  try {
    const status = request.nextUrl.searchParams.get("status") ?? "all";
    const query = request.nextUrl.searchParams.get("q") ?? "";
    const loans = await listPublicLoans({ status, query, limit: 50 });
    return NextResponse.json({ ok: true, loans });
  } catch (err) {
    logSafeError("[GET /api/inventory/history] Error:", err);
    return NextResponse.json(
      { ok: false, message: "Gagal memuat riwayat transaksi inventaris." },
      { status: 500 },
    );
  }
}
