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

const FORBIDDEN_SENSITIVE_HEADER_RE = /\b(wa|whatsapp|nrp|kontak|hp|telepon|phone)\b/i;

describe("D12 — CSV Data Minimization (Zero WA/NRP/contact for ALL roles; Catatan Kondisi super-admin-only)", () => {
  const CANARY_SURAT_WA_RAW = "081299988877";
  const CANARY_SURAT_WA_NORM = "6281299988877";
  const CANARY_NRP_PJ = "3124609911";
  const CANARY_NRP_KETUPEL = "3124609922";
  const CANARY_LOAN_WA_RAW = "081277766655";
  const CANARY_LOAN_WA_NORM = "6281277766655";
  const CANARY_CONDITION_NOTE = "Lensa sedikit tergores, konfirmasi ke Budi 081255544433";

  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("never exposes WA, NRP, or contact columns or canary values on export/tickets for EITHER operator or super-admin", async () => {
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
            namaKegiatan: "Seminar D12 Minimisasi 1",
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
            namaKegiatan: "Seminar D12 Minimisasi 2",
            ditujukanUntuk: "Kabag Umum",
            tanggalAcara: futureDateIso(12),
            tempat: "Aula",
            tanpaJamKhusus: true,
            deadlineSurat: futureDateIso(7),
            namaPj: "Sinta Canari",
            nrpPj: "3124601111",
            kontakPj: "081211112222",
            namaKetupel: "Ketupel Canari",
            nrpKetupel: "3124601112",
          },
        },
      }),
    );
    expect(res2.status).toBe(201);

    const expectedTicketHeaders = [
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
    ];

    for (const roleCase of [
      { label: "operator", setup: asOperator },
      { label: "admin", setup: asAdmin },
    ] as const) {
      roleCase.setup();

      const res = await invokeRouteHandler(
        getAdminExportTickets,
        createNextRequest("/api/admin/export/tickets", { method: "GET" }),
      );
      expect(res.status, `${roleCase.label} export/tickets HTTP status`).toBe(200);
      const csvText = await res.text();
      const rows = parseCsvRows(csvText);
      const header = rows[0]!;

      expect(header, `${roleCase.label} export/tickets header`).toEqual(expectedTicketHeaders);
      for (const col of header) {
        expect(
          col,
          `${roleCase.label} header must never contain WA/NRP/contact: ${col}`,
        ).not.toMatch(FORBIDDEN_SENSITIVE_HEADER_RE);
      }

      // Canary WA & NRP values must NEVER appear anywhere in CSV body for ANY role
      expect(csvText, `${roleCase.label} body leaks normalized WA`).not.toContain(
        CANARY_SURAT_WA_NORM,
      );
      expect(csvText, `${roleCase.label} body leaks raw WA`).not.toContain(CANARY_SURAT_WA_RAW);
      expect(csvText, `${roleCase.label} body leaks NRP PJ`).not.toContain(CANARY_NRP_PJ);
      expect(csvText, `${roleCase.label} body leaks NRP Ketupel`).not.toContain(CANARY_NRP_KETUPEL);

      // Truncated warning row matches exact 11-column header length
      const truncRes = await invokeRouteHandler(
        getAdminExportTickets,
        createNextRequest("/api/admin/export/tickets", {
          method: "GET",
          searchParams: { limit: "1" },
        }),
      );
      expect(truncRes.status).toBe(200);
      expect(parseCsvRows(await truncRes.text()).at(-1)).toHaveLength(11);
    }
  });

  it("never exposes WA/contact on export/loans for ANY role, and restricts Catatan Kondisi strictly to super-admin", async () => {
    const db = getDb();
    const [item] = await db
      .insert(inventoryItems)
      .values({ name: "Kamera D12", category: "Dokumentasi", stockTotal: 3, active: true })
      .returning();

    // Loan 1: returned loan with a free-text `returnConditionNote` canary and borrower WA canary
    const loan1Res = await invokeRouteHandler<{
      ok: boolean;
      result: { ticket: { id: number; code: string }; loanId: number };
    }>(
      postInventoryLoans,
      createNextRequest("/api/inventory/loans", {
        method: "POST",
        ip: "198.51.100.111",
        body: {
          department: "MEDFO",
          purpose: "Liputan D12 Returned",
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

    await db
      .update(loans)
      .set({
        status: "returned",
        returnedAt: sql`now()`,
        returnConditionNote: CANARY_CONDITION_NOTE,
      })
      .where(eq(loans.id, loan1.loanId));

    // Loan 2: anonymized loan (contactAnonymizedAt set, borrower & condition note cleared)
    const loan2Res = await invokeRouteHandler<{
      ok: boolean;
      result: { ticket: { id: number; code: string }; loanId: number };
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
      .update(tickets)
      .set({
        requesterName: null,
        requesterContact: null,
        contactAnonymizedAt: sql`now()`,
      })
      .where(eq(tickets.id, loan2.ticket.id));
    await db
      .update(loans)
      .set({
        status: "returned",
        returnedAt: sql`now()`,
        borrowerName: null,
        borrowerContact: null,
        returnConditionNote: null,
      })
      .where(eq(loans.id, loan2.loanId));

    // Loan 3: active unreturned loan (not anonymized, no returnConditionNote yet -> empty string for admin)
    const loan3Res = await invokeRouteHandler<{
      ok: boolean;
      result: { ticket: { id: number; code: string }; loanId: number };
    }>(
      postInventoryLoans,
      createNextRequest("/api/inventory/loans", {
        method: "POST",
        ip: "198.51.100.113",
        body: {
          department: "MEDFO",
          purpose: "Liputan D12 Aktif",
          borrowDate: futureDateIso(1),
          dueDate: futureDateIso(3),
          borrowerName: "Dika Aktif",
          borrowerContact: "081266667777",
          items: [{ itemId: item!.id, qty: 1 }],
        },
      }),
    );
    expect(loan3Res.status).toBe(201);
    const loan3 = (await loan3Res.json()).result;

    // --- 1. OPERATOR: strictly 9 columns, NO Catatan Kondisi, NO WA/contact ---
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
    ]);
    for (const col of opHeader) {
      expect(col).not.toMatch(FORBIDDEN_SENSITIVE_HEADER_RE);
    }
    expect(opHeader).not.toContain("Catatan Kondisi");
    expect(opText).not.toContain(CANARY_LOAN_WA_NORM);
    expect(opText).not.toContain(CANARY_LOAN_WA_RAW);
    expect(opText).not.toContain(CANARY_CONDITION_NOTE);

    const opTruncRes = await invokeRouteHandler(
      getAdminExportLoans,
      createNextRequest("/api/admin/export/loans", {
        method: "GET",
        searchParams: { limit: "1" },
      }),
    );
    expect(opTruncRes.status).toBe(200);
    expect(parseCsvRows(await opTruncRes.text()).at(-1)).toHaveLength(9);

    // --- 2. SUPER-ADMIN: strictly 10 columns (includes Catatan Kondisi, NO WA/contact) ---
    asAdmin();
    const adminRes = await invokeRouteHandler(
      getAdminExportLoans,
      createNextRequest("/api/admin/export/loans", { method: "GET" }),
    );
    expect(adminRes.status).toBe(200);
    const adminText = await adminRes.text();
    const adminRows = parseCsvRows(adminText);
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
    ]);
    for (const col of adminHeader) {
      expect(col).not.toMatch(FORBIDDEN_SENSITIVE_HEADER_RE);
    }
    expect(adminText).not.toContain(CANARY_LOAN_WA_NORM);
    expect(adminText).not.toContain(CANARY_LOAN_WA_RAW);

    const returnedRow = adminRows.find((r) => r[0] === loan1.ticket.code);
    expect(returnedRow).toBeDefined();
    expect(returnedRow![9]).toBe(CANARY_CONDITION_NOTE);

    const anonRow = adminRows.find((r) => r[0] === loan2.ticket.code);
    expect(anonRow).toBeDefined();
    expect(anonRow![4]).toBe("(dianonimkan)");
    expect(anonRow![9]).toBe("(dianonimkan)");

    const activeRow = adminRows.find((r) => r[0] === loan3.ticket.code);
    expect(activeRow).toBeDefined();
    expect(activeRow![9]).toBe("");

    const adminTruncRes = await invokeRouteHandler(
      getAdminExportLoans,
      createNextRequest("/api/admin/export/loans", {
        method: "GET",
        searchParams: { limit: "1" },
      }),
    );
    expect(adminTruncRes.status).toBe(200);
    expect(parseCsvRows(await adminTruncRes.text()).at(-1)).toHaveLength(10);
  });
});
