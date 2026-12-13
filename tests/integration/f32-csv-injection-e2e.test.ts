import { beforeEach, describe, expect, it } from "vitest";
import { GET as getAdminExportLoans } from "@/app/api/admin/export/loans/route";
import { GET as getAdminExportTickets } from "@/app/api/admin/export/tickets/route";
import { POST as postInventoryLoans } from "@/app/api/inventory/loans/route";
import { POST as postSurat } from "@/app/api/tickets/surat/route";
import { getDb } from "@/db";
import { inventoryItems } from "@/db/schema";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

function getFutureDateIso(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return d.toISOString().slice(0, 10);
}

/**
 * Minimal RFC 4180 CSV parser for verifying exported cell contents end-to-end.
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

describe("F-32: end-to-end form submission to CSV export neutralizes spreadsheet formulas", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("neutralizes direct and zero-width-prefixed formula payloads submitted via Surat & Loan forms in exported CSVs", async () => {
    const db = getDb();
    const [item] = await db
      .insert(inventoryItems)
      .values({ name: "Speaker F32", category: "Audio", stockTotal: 3, active: true })
      .returning();

    const payloads = [
      "=CMD|' /C calc'!A0",
      '\u200B=HYPERLINK("https://evil.example")',
      "\uFEFF+1+1",
      "-2+3",
      "@SUM(A1:A5)",
    ];

    for (let i = 0; i < payloads.length; i++) {
      const res = await invokeRouteHandler(
        postSurat,
        createNextRequest("/api/tickets/surat", {
          method: "POST",
          ip: `198.51.100.${80 + i}`,
          body: {
            values: {
              departemen: "MEDFO",
              jenisSurat: "Undangan",
              namaKegiatan: payloads[i]!,
              ditujukanUntuk: "Wadir PENS",
              tanggalAcara: getFutureDateIso(10),
              tempat: "Ruang 102",
              tanpaJamKhusus: true,
              deadlineSurat: getFutureDateIso(6),
              namaPj: `\u200B=PJ${i}`,
              nrpPj: `212360010${i}`,
              kontakPj: `08123456010${i}`,
              namaKetupel: "Ketupel Aman",
              nrpKetupel: `212361010${i}`,
            },
          },
        }),
      );
      expect(res.status, `Surat #${i} should be accepted`).toBe(201);
    }

    const loanRes = await invokeRouteHandler(
      postInventoryLoans,
      createNextRequest("/api/inventory/loans", {
        method: "POST",
        ip: "198.51.100.90",
        body: {
          department: "MEDFO",
          purpose: '\u200B+IMPORTXML("https://evil.example","//a")',
          borrowDate: getFutureDateIso(2),
          dueDate: getFutureDateIso(4),
          borrowerName: "\uFEFF@EVIL",
          borrowerContact: "081234569999",
          items: [{ itemId: item!.id, qty: 1 }],
        },
      }),
    );
    expect(loanRes.status).toBe(201);

    asAdmin();

    const ticketCsvRes = await invokeRouteHandler(
      getAdminExportTickets,
      createNextRequest("/api/admin/export/tickets", { method: "GET" }),
    );
    expect(ticketCsvRes.status).toBe(200);
    const ticketRows = parseCsvRows(await ticketCsvRes.text());
    const ticketDataRows = ticketRows.slice(1).filter((r) => r[0]?.startsWith("SRT-"));
    expect(ticketDataRows).toHaveLength(payloads.length);

    for (const row of ticketDataRows) {
      const titleCell = row[4] ?? "";
      const pjCell = row[5] ?? "";
      expect(
        titleCell.startsWith("'"),
        `Title cell must be escaped: ${JSON.stringify(titleCell)}`,
      ).toBe(true);
      expect(pjCell.startsWith("'"), `PJ cell must be escaped: ${JSON.stringify(pjCell)}`).toBe(
        true,
      );
    }

    const loanCsvRes = await invokeRouteHandler(
      getAdminExportLoans,
      createNextRequest("/api/admin/export/loans", { method: "GET" }),
    );
    expect(loanCsvRes.status).toBe(200);
    const loanRows = parseCsvRows(await loanCsvRes.text());
    expect(loanRows.length).toBeGreaterThanOrEqual(2);
    const loanRow = loanRows[1]!;
    expect(
      loanRow[3]?.startsWith("'"),
      `Purpose cell must be escaped: ${JSON.stringify(loanRow[3])}`,
    ).toBe(true);
    expect(
      loanRow[4]?.startsWith("'"),
      `Borrower cell must be escaped: ${JSON.stringify(loanRow[4])}`,
    ).toBe(true);
  });
});
