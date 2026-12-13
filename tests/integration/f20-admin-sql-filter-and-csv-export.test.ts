import { beforeEach, describe, expect, it } from "vitest";
import { GET as exportLoansCsv } from "@/app/api/admin/export/loans/route";
import { GET as exportTicketsCsv } from "@/app/api/admin/export/tickets/route";
import { GET as getAdminLoans } from "@/app/api/admin/inventory/loans/route";
import { GET as getAdminTickets } from "@/app/api/admin/tickets/route";
import { getDb } from "@/db";
import { inventoryItems, loanItems, loans, tickets } from "@/db/schema";
import { getTodayWibDateString } from "@/modules/forms/validators";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

function addDaysIso(iso: string, delta: number): string {
  const dt = new Date(`${iso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

describe("F-20 — Admin SQL Filtering Before LIMIT & Non-Silent CSV Export Bounds", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    asAdmin();
  });

  it("filters tickets by search query `q` in SQL BEFORE applying LIMIT so older tickets are never missed", async () => {
    const db = getDb();
    const baseMs = Date.now() - 60 * 60 * 1000;

    // Insert the target ticket as the OLDEST row (created first)
    await db.insert(tickets).values({
      code: "SRT-2001",
      publicToken: generatePublicTrackingToken(),
      service: "surat",
      status: "selesai",
      title: "Undangan Rapat Khusus Jarum Dalam Jerami",
      department: "BPH",
      requesterName: "Zaskia Khusus",
      payload: {},
      createdAt: new Date(baseMs),
      updatedAt: new Date(baseMs),
    });

    // Insert 12 newer decoy tickets so SRT-2001 falls beyond limit=5
    for (let i = 2; i <= 13; i++) {
      const ts = new Date(baseMs + i * 60_000);
      await db.insert(tickets).values({
        code: `SRT-20${String(i).padStart(2, "0")}`,
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "baru",
        title: `Tiket Decoy Baru #${i}`,
        department: "MEDFO",
        requesterName: `Peminta ${i}`,
        payload: {},
        createdAt: ts,
        updatedAt: ts,
      });
    }

    const res = await invokeRouteHandler<{
      ok: boolean;
      tickets: Array<{ code: string }>;
      totalCount: number;
      truncated: boolean;
    }>(
      getAdminTickets,
      createNextRequest("/api/admin/tickets?q=Jarum+Dalam+Jerami&limit=5", { method: "GET" }),
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.tickets.map((t) => t.code)).toEqual(["SRT-2001"]);
    expect(body.totalCount).toBe(1);
    expect(body.truncated).toBe(false);

    // Unfiltered query with limit=5 reports totalCount=13 and truncated=true
    const page1Res = await invokeRouteHandler<{
      ok: boolean;
      tickets: Array<{ code: string }>;
      totalCount: number;
      truncated: boolean;
    }>(getAdminTickets, createNextRequest("/api/admin/tickets?limit=5", { method: "GET" }));
    const page1 = await page1Res.json();
    expect(page1.tickets).toHaveLength(5);
    expect(page1.totalCount).toBe(13);
    expect(page1.truncated).toBe(true);
  });

  it("filters admin loans by effectiveStatus (overdue/borrowed) and item/borrower query in SQL BEFORE LIMIT", async () => {
    const db = getDb();
    const todayWib = getTodayWibDateString();
    const baseMs = Date.now() - 60 * 60 * 1000;

    const [rareItem] = await db
      .insert(inventoryItems)
      .values({
        name: "Proyektor Laser Langka",
        category: "Elektronik",
        stockTotal: 2,
        active: true,
      })
      .returning();
    const [commonItem] = await db
      .insert(inventoryItems)
      .values({ name: "Kabel HDMI Biasa", category: "Logistik", stockTotal: 10, active: true })
      .returning();

    // Oldest loan: overdue + rareItem
    const [oldTicket] = await db
      .insert(tickets)
      .values({
        code: "INV-2001",
        publicToken: generatePublicTrackingToken(),
        service: "inventaris",
        status: "diproses",
        title: "Peminjaman Overdue Lama",
        department: "BPH",
        payload: {},
        createdAt: new Date(baseMs),
        updatedAt: new Date(baseMs),
      })
      .returning();
    const [oldLoan] = await db
      .insert(loans)
      .values({
        ticketId: oldTicket!.id,
        borrowerName: "Nadia Overdue",
        borrowerContact: "6281111112001",
        department: "BPH",
        purpose: "Seminar Nasional Lama",
        borrowDate: addDaysIso(todayWib, -5),
        dueDate: addDaysIso(todayWib, -2),
        status: "borrowed",
        createdAt: new Date(baseMs),
        updatedAt: new Date(baseMs),
      })
      .returning();
    await db.insert(loanItems).values({ loanId: oldLoan!.id, itemId: rareItem!.id, qty: 1 });

    // Insert 10 newer returned loans so INV-2001 falls outside limit=4
    for (let i = 2; i <= 11; i++) {
      const ts = new Date(baseMs + i * 60_000);
      const [t] = await db
        .insert(tickets)
        .values({
          code: `INV-20${String(i).padStart(2, "0")}`,
          publicToken: generatePublicTrackingToken(),
          service: "inventaris",
          status: "selesai",
          title: `Pinjaman Selesai ${i}`,
          department: "MEDFO",
          payload: {},
          createdAt: ts,
          updatedAt: ts,
        })
        .returning();
      const [l] = await db
        .insert(loans)
        .values({
          ticketId: t!.id,
          borrowerName: `Peminjam ${i}`,
          borrowerContact: `62811111120${String(i).padStart(2, "0")}`,
          department: "MEDFO",
          purpose: `Acara Rutin ${i}`,
          borrowDate: addDaysIso(todayWib, -1),
          dueDate: addDaysIso(todayWib, 1),
          status: "returned",
          createdAt: ts,
          updatedAt: ts,
        })
        .returning();
      await db.insert(loanItems).values({ loanId: l!.id, itemId: commonItem!.id, qty: 1 });
    }

    // Filter status=overdue with limit=4 MUST return INV-2001
    const overdueRes = await invokeRouteHandler<{
      ok: boolean;
      loans: Array<{ ticketCode: string; effectiveStatus: string }>;
      totalCount: number;
      truncated: boolean;
    }>(
      getAdminLoans,
      createNextRequest("/api/admin/inventory/loans?status=overdue&limit=4", { method: "GET" }),
    );
    expect(overdueRes.status).toBe(200);
    const overdueBody = await overdueRes.json();
    expect(overdueBody.loans.map((l) => l.ticketCode)).toEqual(["INV-2001"]);
    expect(overdueBody.loans[0]?.effectiveStatus).toBe("overdue");
    expect(overdueBody.totalCount).toBe(1);
    expect(overdueBody.truncated).toBe(false);

    // Search by item name with limit=4 MUST also find INV-2001
    const itemQueryRes = await invokeRouteHandler<{
      ok: boolean;
      loans: Array<{ ticketCode: string }>;
      totalCount: number;
    }>(
      getAdminLoans,
      createNextRequest("/api/admin/inventory/loans?q=Proyektor+Laser+Langka&limit=4", {
        method: "GET",
      }),
    );
    const itemQueryBody = await itemQueryRes.json();
    expect(itemQueryBody.loans.map((l) => l.ticketCode)).toEqual(["INV-2001"]);
    expect(itemQueryBody.totalCount).toBe(1);
  });

  it("never silently truncates ticket or loan CSV exports: sends explicit truncation headers and embeds a clear warning row when bounded", async () => {
    const db = getDb();
    const todayWib = getTodayWibDateString();
    const [item] = await db
      .insert(inventoryItems)
      .values({ name: "Mic Wireless", category: "Audio", stockTotal: 10, active: true })
      .returning();

    for (let i = 1; i <= 10; i++) {
      const [t] = await db
        .insert(tickets)
        .values({
          code: `INV-21${String(i).padStart(2, "0")}`,
          publicToken: generatePublicTrackingToken(),
          service: "inventaris",
          status: "selesai",
          title: i === 1 ? "Kegiatan LPJ Khusus Pertama" : `Kegiatan LPJ #${i}`,
          department: "MEDFO",
          requesterName: `PJ ${i}`,
          payload: {},
        })
        .returning();

      const [l] = await db
        .insert(loans)
        .values({
          ticketId: t!.id,
          borrowerName: `PJ ${i}`,
          borrowerContact: `62812000021${String(i).padStart(2, "0")}`,
          department: "MEDFO",
          purpose: `Keperluan LPJ #${i}`,
          borrowDate: todayWib,
          dueDate: addDaysIso(todayWib, 2),
          status: "returned",
        })
        .returning();
      await db.insert(loanItems).values({ loanId: l!.id, itemId: item!.id, qty: 1 });
    }

    // 1. Default tickets CSV export returns all 10 rows with truncated=false and NO warning row
    const fullTicketsRes = await invokeRouteHandler(
      exportTicketsCsv,
      createNextRequest("/api/admin/export/tickets", { method: "GET" }),
    );
    expect(fullTicketsRes.status).toBe(200);
    expect(fullTicketsRes.headers.get("x-export-truncated")).toBe("false");
    expect(fullTicketsRes.headers.get("x-export-total-rows")).toBe("10");
    expect(fullTicketsRes.headers.get("x-export-returned-rows")).toBe("10");
    expect(fullTicketsRes.headers.get("x-export-warning")).toBeNull();
    const fullTicketsCsv = await fullTicketsRes.text();
    expect(fullTicketsCsv).not.toContain("EKSPOR TERPOTONG");
    expect(fullTicketsCsv).toContain("Kegiatan LPJ Khusus Pertama");

    // 2. Tickets CSV export respects `?q=` filter
    const filteredTicketsRes = await invokeRouteHandler(
      exportTicketsCsv,
      createNextRequest("/api/admin/export/tickets?q=Khusus+Pertama", { method: "GET" }),
    );
    expect(filteredTicketsRes.headers.get("x-export-total-rows")).toBe("1");
    expect(filteredTicketsRes.headers.get("x-export-returned-rows")).toBe("1");
    expect(filteredTicketsRes.headers.get("x-export-truncated")).toBe("false");

    // 3. Bounded tickets CSV export (`?limit=4`) MUST flag truncation in BOTH headers AND CSV body
    const boundedTicketsRes = await invokeRouteHandler(
      exportTicketsCsv,
      createNextRequest("/api/admin/export/tickets?limit=4", { method: "GET" }),
    );
    expect(boundedTicketsRes.status).toBe(200);
    expect(boundedTicketsRes.headers.get("x-export-truncated")).toBe("true");
    expect(boundedTicketsRes.headers.get("x-export-total-rows")).toBe("10");
    expect(boundedTicketsRes.headers.get("x-export-returned-rows")).toBe("4");
    expect(boundedTicketsRes.headers.get("x-export-warning")).toMatch(/4.*10/);
    const boundedTicketsCsv = await boundedTicketsRes.text();
    expect(boundedTicketsCsv).toContain("EKSPOR TERPOTONG");

    // 4. Bounded loans CSV export (`?limit=3`) MUST also flag truncation in BOTH headers AND CSV body
    const boundedLoansRes = await invokeRouteHandler(
      exportLoansCsv,
      createNextRequest("/api/admin/export/loans?limit=3", { method: "GET" }),
    );
    expect(boundedLoansRes.status).toBe(200);
    expect(boundedLoansRes.headers.get("x-export-truncated")).toBe("true");
    expect(boundedLoansRes.headers.get("x-export-total-rows")).toBe("10");
    expect(boundedLoansRes.headers.get("x-export-returned-rows")).toBe("3");
    expect(boundedLoansRes.headers.get("x-export-warning")).toMatch(/3.*10/);
    const boundedLoansCsv = await boundedLoansRes.text();
    expect(boundedLoansCsv).toContain("EKSPOR TERPOTONG");
  });
});
