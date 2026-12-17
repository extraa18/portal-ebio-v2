import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { buildCsvDocument } from "@/modules/admin/csv";
import { getTodayWibDateString } from "@/modules/forms/validators";
import { ADMIN_LOANS_CSV_EXPORT_MAX_ROWS, queryAdminLoans } from "@/modules/inventory/service";

function parseExportLimit(raw: string | null): number {
  if (!raw) return ADMIN_LOANS_CSV_EXPORT_MAX_ROWS;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return ADMIN_LOANS_CSV_EXPORT_MAX_ROWS;
  return Math.min(Math.max(parsed, 1), ADMIN_LOANS_CSV_EXPORT_MAX_ROWS);
}

export async function GET(request: NextRequest) {
  let isSuperAdmin = false;
  try {
    const { admin } = await requireAdminApi();
    isSuperAdmin = admin.role === "admin";
  } catch (err) {
    const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
    const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
    return NextResponse.json({ ok: false, message: "Sesi admin tidak valid." }, { status });
  }

  const sp = request.nextUrl.searchParams;
  const exportLimit = parseExportLimit(sp.get("limit"));
  const result = await queryAdminLoans({
    status: sp.get("status") ?? "all",
    query: sp.get("q") ?? undefined,
    limit: exportLimit,
    maxLimit: ADMIN_LOANS_CSV_EXPORT_MAX_ROWS,
  });

  // D12 (data minimization): CSV export NEVER includes borrower WA/contact for ANY role.
  // `Catatan Kondisi` (free-text return note, D8) is restricted strictly to super-admins.
  const csvHeaders = [
    "Kode Tiket",
    "Status Efektif",
    "Departemen",
    "Keperluan Proker",
    "Penanggung Jawab",
    "Tanggal Pinjam",
    "Tanggal Kembali",
    "Daftar Barang",
    "Waktu Dikembalikan (UTC)",
    ...(isSuperAdmin ? ["Catatan Kondisi"] : []),
  ];

  const rows: Array<Array<string>> = result.items.map((l) => {
    const baseRow = [
      l.ticketCode,
      l.effectiveStatus,
      l.department ?? "",
      l.purpose,
      l.borrowerName ?? "(dianonimkan)",
      l.borrowDate,
      l.dueDate,
      l.items.map((i) => `${i.itemName} (${i.qty}x)`).join("; "),
      l.returnedAt ?? "",
    ];
    if (!isSuperAdmin) {
      return baseRow;
    }
    const isAnonymized =
      l.contactAnonymizedAt !== null || (l.borrowerName === null && l.borrowerContact === null);
    const conditionDisplay = isAnonymized ? "(dianonimkan)" : (l.returnConditionNote ?? "");
    return [...baseRow, conditionDisplay];
  });

  const headers: Record<string, string> = {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="rekap-inventaris-ebio-${getTodayWibDateString()}.csv"`,
    "Cache-Control": "no-store",
    "X-Export-Total-Rows": String(result.totalCount),
    "X-Export-Returned-Rows": String(result.items.length),
    "X-Export-Limit": String(result.limit),
    "X-Export-Truncated": result.truncated ? "true" : "false",
  };

  if (result.truncated) {
    const warning = `Ekspor terpotong: menampilkan ${result.items.length} dari ${result.totalCount} total peminjaman (batas ${result.limit} baris). Persempit filter status atau kata kunci agar seluruh data terekspor utuh.`;
    headers["X-Export-Warning"] = warning;
    rows.push([
      "[PERINGATAN: EKSPOR TERPOTONG]",
      warning,
      ...Array<string>(csvHeaders.length - 2).fill(""),
    ]);
  }

  const csv = buildCsvDocument(csvHeaders, rows);

  return new NextResponse(csv, { status: 200, headers });
}
