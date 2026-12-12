import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { buildCsvDocument } from "@/modules/admin/csv";
import { getTodayWibDateString } from "@/modules/forms/validators";
import { listAdminLoans } from "@/modules/inventory/service";

export async function GET(request: NextRequest) {
  try {
    await requireAdminApi();
  } catch (err) {
    const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
    const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
    return NextResponse.json({ ok: false, message: "Sesi admin tidak valid." }, { status });
  }

  const sp = request.nextUrl.searchParams;
  const loans = await listAdminLoans({
    status: sp.get("status") ?? "all",
    limit: 150,
  });

  const csv = buildCsvDocument(
    [
      "Kode Tiket",
      "Status Efektif",
      "Departemen",
      "Keperluan Proker",
      "Penanggung Jawab",
      "Tanggal Pinjam",
      "Tanggal Kembali",
      "Daftar Barang",
      "Waktu Dikembalikan (UTC)",
      "Catatan Kondisi",
    ],
    loans.map((l) => [
      l.ticketCode,
      l.effectiveStatus,
      l.department ?? "",
      l.purpose,
      l.borrowerName ?? "(dianonimkan)",
      l.borrowDate,
      l.dueDate,
      l.items.map((i) => `${i.itemName} (${i.qty}x)`).join("; "),
      l.returnedAt ?? "",
      l.returnConditionNote ?? "",
    ]),
  );

  const today = getTodayWibDateString();
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="rekap-inventaris-ebio-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
