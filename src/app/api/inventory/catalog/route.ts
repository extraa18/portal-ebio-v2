import { NextRequest, NextResponse } from "next/server";
import { logSafeError } from "@/lib/safe-log";
import { listCatalogWithAvailability } from "@/modules/inventory/service";

export async function GET(request: NextRequest) {
  try {
    const borrowDate = request.nextUrl.searchParams.get("borrowDate") ?? undefined;
    const dueDate = request.nextUrl.searchParams.get("dueDate") ?? undefined;
    const items = await listCatalogWithAvailability({ borrowDate, dueDate });
    return NextResponse.json({ ok: true, items });
  } catch (err) {
    logSafeError("[GET /api/inventory/catalog] Error:", err);
    return NextResponse.json(
      { ok: false, message: "Gagal memuat ketersediaan katalog barang." },
      { status: 500 },
    );
  }
}
