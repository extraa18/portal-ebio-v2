import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { buildCsvDocument } from "@/modules/admin/csv";
import { ADMIN_CSV_EXPORT_MAX_ROWS, queryAdminTickets } from "@/modules/admin/service";
import { getTodayWibDateString } from "@/modules/forms/validators";

function parseExportLimit(raw: string | null): number {
  if (!raw) return ADMIN_CSV_EXPORT_MAX_ROWS;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return ADMIN_CSV_EXPORT_MAX_ROWS;
  return Math.min(Math.max(parsed, 1), ADMIN_CSV_EXPORT_MAX_ROWS);
}

function readPayloadString(
  payload: Record<string, unknown> | null | undefined,
  key: string,
): string {
  if (!payload) return "";
  const val = payload[key];
  return typeof val === "string" ? val : "";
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
  const result = await queryAdminTickets({
    service: sp.get("service") ?? undefined,
    status: sp.get("status") ?? undefined,
    department: sp.get("department") ?? undefined,
    from: sp.get("from") ?? undefined,
    to: sp.get("to") ?? undefined,
    q: sp.get("q") ?? undefined,
    limit: exportLimit,
    maxLimit: ADMIN_CSV_EXPORT_MAX_ROWS,
    includePayload: isSuperAdmin,
  });

  // D12: Operators receive operational columns only (no WA contact, NRP PJ, or NRP Ketupel).
  // Super-admins receive the full 14-column export including contact & NRP fields.
  const csvHeaders = [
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
    ...(isSuperAdmin ? ["Kontak / WA Peminta", "NRP PJ", "NRP Ketupel"] : []),
  ];

  const rows: Array<Array<string>> = result.items.map((t) => {
    const baseRow = [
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
    ];
    if (!isSuperAdmin) {
      return baseRow;
    }
    const contactDisplay = t.contactAnonymizedAt
      ? "(dianonimkan)"
      : (t.requesterContact ?? "(dianonimkan)");
    return [
      ...baseRow,
      contactDisplay,
      readPayloadString(t.payload, "nrpPj"),
      readPayloadString(t.payload, "nrpKetupel"),
    ];
  });

  const headers: Record<string, string> = {
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="rekap-tiket-ebio-${getTodayWibDateString()}.csv"`,
    "Cache-Control": "no-store",
    "X-Export-Total-Rows": String(result.totalCount),
    "X-Export-Returned-Rows": String(result.items.length),
    "X-Export-Limit": String(result.limit),
    "X-Export-Truncated": result.truncated ? "true" : "false",
  };

  if (result.truncated) {
    const warning = `Ekspor terpotong: menampilkan ${result.items.length} dari ${result.totalCount} total tiket (batas ${result.limit} baris). Persempit rentang tanggal atau filter layanan agar seluruh data terekspor utuh.`;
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
