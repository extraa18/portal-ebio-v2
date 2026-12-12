import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { buildCsvDocument } from "@/modules/admin/csv";
import { listAdminTickets } from "@/modules/admin/service";
import { getTodayWibDateString } from "@/modules/forms/validators";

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
    limit: 500,
  });

  const csv = buildCsvDocument(
    [
      "Kode Tiket",
      "Layanan",
      "Status",
      "Departemen",
      "Judul / Kegiatan",
      "Penanggung Jawab",
      "Penangani CP",
      "Batas Tanggal",
      "Tahan Data",
      "Tanggal Masuk (UTC)",
      "Tanggal Selesai (UTC)",
    ],
    tickets.map((t) => [
      t.code,
      t.service,
      t.status,
      t.department ?? "",
      t.title,
      t.requesterName ?? "(dianonimkan)",
      t.assignedName ?? "",
      t.dueDate ?? "",
      t.retainPermanently ? "Ya" : "Tidak",
      t.createdAt,
      t.completedAt ?? "",
    ]),
  );

  const today = getTodayWibDateString();
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="rekap-tiket-ebio-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
