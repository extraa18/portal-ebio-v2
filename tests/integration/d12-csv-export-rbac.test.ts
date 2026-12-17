import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as getAdminExportLoans } from "@/app/api/admin/export/loans/route";
import { GET as getAdminExportTickets } from "@/app/api/admin/export/tickets/route";
import { POST as postInventoryLoans } from "@/app/api/inventory/loans/route";
import { POST as postSurat } from "@/app/api/tickets/surat/route";
import { getDb } from "@/db";
import { inventoryItems, loans, tickets } from "@/db/schema";
import { asAdmin, asOperator } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

function futureDateIso(daysAhead: number): string {
  return new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Minimal RFC 4180 CSV parser matching `tests/integration/f32-csv-injection-e2e.test.ts`.
 */
function parseCsvRows(csvText: string): string[][] {
  const text = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r" && text[i + 1] === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
      i++;
    } else if (ch === "\n") {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

describe("D12 — CSV Export Role Minimization (Operator omits contact/WA/NRP; Super-Admin gets full export)", () => {
  const CANARY_SURAT_WA_RAW = "081299988877";
  const CANARY_SURAT_WA_NORM = "6281299988877";
  const CANARY_NRP_PJ = "3124609911";
  const CANARY_NRP_KETUPEL = "3124609922";
  const CANARY_LOAN_WA_RAW = "081277766655";
  const CANARY_LOAN_WA_NORM = "6281277766655";

  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("omits Kontak/WA Peminta, NRP PJ, and NRP Ketupel for operator on export/tickets while returning full 14 columns for super-admin", async () => {
    const db = getDb();

    // Ticket 1: active Surat ticket containing WA, NRP PJ, and NRP Ketupel canaries
    const res1 = await invokeRouteHandler<{
      ok: boolean;
      result: { ticket: { id: number; code: string } };
    }>(
      postSurat,
      createNextRequest("/api/tickets/surat", {
        method: "POST",
        ip: "198.51.100.101",
        body: {
          values: {
            departemen: "MEDFO",
            jenisSurat: "Undangan",
            namaKegiatan: "Seminar D12 Aktif",
            ditujukanUntuk: "Wadir PENS",
            tanggalAcara: futureDateIso(10),
            tempat: "Ruang 101",
            tanpaJamKhusus: true,
            deadlineSurat: futureDateIso(6),
            namaPj: "Budi Canari",
            nrpPj: CANARY_NRP_PJ,
            kontakPj: CANARY_SURAT_WA_RAW,
            namaKetupel: "Sari Canari",
            nrpKetupel: CANARY_NRP_KETUPEL,
          },
        },
      }),
    );
    expect(res1.status).toBe(201);
    const created1 = (await res1.json()).result;

    // Ticket 2: already-anonymized Surat ticket to verify `(dianonimkan)` rendering & truncation padding
    const res2 = await invokeRouteHandler<{
      ok: boolean;
      result: { ticket: { id: number; code: string } };
    }>(
      postSurat,
      createNextRequest("/api/tickets/surat", {
        method: "POST",
        ip: "198.51.100.102",
        body: {
          values: {
            departemen: "PSDM",
            jenisSurat: "Undangan",
            namaKegiatan: "Seminar D12 Teranonimkan",
            ditujukanUntuk: "Kabag Umum",
            tanggalAcara: futureDateIso(12),
            tempat: "Aula",
            tanpaJamKhusus: true,
            deadlineSurat: futureDateIso(7),
            namaPj: "Lama Terhapus",
            nrpPj: "3124601111",
            kontakPj: "081211112222",
            namaKetupel: "Ketupel Lama",
            nrpKetupel: "3124601112",
          },
        },
      }),
    );
    expect(res2.status).toBe(201);
    const created2 = (await res2.json()).result;

    await db
      .update(tickets)
      .set({
        requesterName: null,
        requesterContact: null,
        payload: { departemen: "PSDM", namaKegiatan: "Seminar D12 Teranonimkan" },
        contactAnonymizedAt: sql`now()`,
      })
      .where(eq(tickets.id, created2.ticket.id));

    // --- 1. OPERATOR: strictly 11 non-sensitive columns, ZERO WA/NRP anywhere in CSV ---
    asOperator();
    const opRes = await invokeRouteHandler(
      getAdminExportTickets,
      createNextRequest("/api/admin/export/tickets", { method: "GET" }),
    );
    expect(opRes.status).toBe(200);
    const opText = await opRes.text();
    const opRows = parseCsvRows(opText);
    const opHeader = opRows[0]!;

    expect(opHeader).toEqual([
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
    ]);
    expect(opHeader).not.toContain("Kontak / WA Peminta");
    expect(opHeader).not.toContain("NRP PJ");
    expect(opHeader).not.toContain("NRP Ketupel");

    // Zero sensitive values anywhere in operator CSV body
    expect(opText).not.toContain(CANARY_SURAT_WA_NORM);
    expect(opText).not.toContain(CANARY_SURAT_WA_RAW);
    expect(opText).not.toContain(CANARY_NRP_PJ);
    expect(opText).not.toContain(CANARY_NRP_KETUPEL);

    // Truncated warning row matches operator column count (11)
    const opTruncRes = await invokeRouteHandler(
      getAdminExportTickets,
      createNextRequest("/api/admin/export/tickets", {
        method: "GET",
        searchParams: { limit: "1" },
      }),
    );
    expect(opTruncRes.status).toBe(200);
    const opTruncRows = parseCsvRows(await opTruncRes.text());
    expect(opTruncRows.at(-1)).toHaveLength(11);

    // --- 2. SUPER-ADMIN: full 14 columns including WA, NRP PJ, and NRP Ketupel ---
    asAdmin();
    const adminRes = await invokeRouteHandler(
      getAdminExportTickets,
      createNextRequest("/api/admin/export/tickets", { method: "GET" }),
    );
    expect(adminRes.status).toBe(200);
    const adminRows = parseCsvRows(await adminRes.text());
    const adminHeader = adminRows[0]!;

    expect(adminHeader).toEqual([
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
      "Kontak / WA Peminta",
      "NRP PJ",
      "NRP Ketupel",
    ]);

    const activeRow = adminRows.find((r) => r[0] === created1.ticket.code);
    expect(activeRow).toBeDefined();
    expect(activeRow![11]).toBe(CANARY_SURAT_WA_NORM);
    expect(activeRow![12]).toBe(CANARY_NRP_PJ);
    expect(activeRow![13]).toBe(CANARY_NRP_KETUPEL);

    const anonRow = adminRows.find((r) => r[0] === created2.ticket.code);
    expect(anonRow).toBeDefined();
    expect(anonRow![5]).toBe("(dianonimkan)");
    expect(anonRow![11]).toBe("(dianonimkan)");
    expect(anonRow![12]).toBe("");
    expect(anonRow![13]).toBe("");

    // Truncated warning row matches super-admin column count (14)
    const adminTruncRes = await invokeRouteHandler(
      getAdminExportTickets,
      createNextRequest("/api/admin/export/tickets", {
        method: "GET",
        searchParams: { limit: "1" },
      }),
    );
    expect(adminTruncRes.status).toBe(200);
    const adminTruncRows = parseCsvRows(await adminTruncRes.text());
    expect(adminTruncRows.at(-1)).toHaveLength(14);
  });

  it("omits Kontak/WA Peminjam for operator on export/loans while returning full 11 columns for super-admin", async () => {
    const db = getDb();
    const [item] = await db
      .insert(inventoryItems)
      .values({ name: "Tripod D12", category: "Dokumentasi", stockTotal: 3, active: true })
      .returning();

    // Loan 1: active loan with canary WA contact
    const loan1Res = await invokeRouteHandler<{
      ok: boolean;
      result: { ticket: { code: string }; loanId: number };
    }>(
      postInventoryLoans,
      createNextRequest("/api/inventory/loans", {
        method: "POST",
        ip: "198.51.100.111",
        body: {
          department: "MEDFO",
          purpose: "Liputan D12 Aktif",
          borrowDate: futureDateIso(1),
          dueDate: futureDateIso(3),
          borrowerName: "Rina Canari",
          borrowerContact: CANARY_LOAN_WA_RAW,
          items: [{ itemId: item!.id, qty: 1 }],
        },
      }),
    );
    expect(loan1Res.status).toBe(201);
    const loan1 = (await loan1Res.json()).result;

    // Loan 2: anonymized loan
    const loan2Res = await invokeRouteHandler<{
      ok: boolean;
      result: { ticket: { code: string }; loanId: number };
    }>(
      postInventoryLoans,
      createNextRequest("/api/inventory/loans", {
        method: "POST",
        ip: "198.51.100.112",
        body: {
          department: "PSDM",
          purpose: "Liputan D12 Anonim",
          borrowDate: futureDateIso(1),
          dueDate: futureDateIso(3),
          borrowerName: "Peminjam Lama",
          borrowerContact: "081233334444",
          items: [{ itemId: item!.id, qty: 1 }],
        },
      }),
    );
    expect(loan2Res.status).toBe(201);
    const loan2 = (await loan2Res.json()).result;

    await db
      .update(loans)
      .set({ borrowerName: null, borrowerContact: null })
      .where(eq(loans.id, loan2.loanId));

    // --- 1. OPERATOR: strictly 10 columns, ZERO borrower WA in header or body ---
    asOperator();
    const opRes = await invokeRouteHandler(
      getAdminExportLoans,
      createNextRequest("/api/admin/export/loans", { method: "GET" }),
    );
    expect(opRes.status).toBe(200);
    const opText = await opRes.text();
    const opRows = parseCsvRows(opText);
    const opHeader = opRows[0]!;

    expect(opHeader).toEqual([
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
    ]);
    expect(opHeader).not.toContain("Kontak / WA Peminjam");
    expect(opText).not.toContain(CANARY_LOAN_WA_NORM);
    expect(opText).not.toContain(CANARY_LOAN_WA_RAW);

    const opTruncRes = await invokeRouteHandler(
      getAdminExportLoans,
      createNextRequest("/api/admin/export/loans", {
        method: "GET",
        searchParams: { limit: "1" },
      }),
    );
    expect(opTruncRes.status).toBe(200);
    expect(parseCsvRows(await opTruncRes.text()).at(-1)).toHaveLength(10);

    // --- 2. SUPER-ADMIN: full 11 columns including Kontak / WA Peminjam ---
    asAdmin();
    const adminRes = await invokeRouteHandler(
      getAdminExportLoans,
      createNextRequest("/api/admin/export/loans", { method: "GET" }),
    );
    expect(adminRes.status).toBe(200);
    const adminRows = parseCsvRows(await adminRes.text());
    const adminHeader = adminRows[0]!;

    expect(adminHeader).toEqual([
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
      "Kontak / WA Peminjam",
    ]);

    const activeLoanRow = adminRows.find((r) => r[0] === loan1.ticket.code);
    expect(activeLoanRow).toBeDefined();
    expect(activeLoanRow![10]).toBe(CANARY_LOAN_WA_NORM);

    const anonLoanRow = adminRows.find((r) => r[0] === loan2.ticket.code);
    expect(anonLoanRow).toBeDefined();
    expect(anonLoanRow![4]).toBe("(dianonimkan)");
    expect(anonLoanRow![10]).toBe("(dianonimkan)");

    const adminTruncRes = await invokeRouteHandler(
      getAdminExportLoans,
      createNextRequest("/api/admin/export/loans", {
        method: "GET",
        searchParams: { limit: "1" },
      }),
    );
    expect(adminTruncRes.status).toBe(200);
    expect(parseCsvRows(await adminTruncRes.text()).at(-1)).toHaveLength(11);
  });
});
