import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET as catalogGet } from "@/app/api/inventory/catalog/route";
import { POST as loansPost } from "@/app/api/inventory/loans/route";
import { getDb } from "@/db";
import { inventoryItems, loanItems, loans, tickets } from "@/db/schema";
import { getTodayWibDateString } from "@/modules/forms/validators";
import { adminUpdateLoanStatus } from "@/modules/inventory/service";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest } from "../helpers/http";

function addDaysIso(isoDate: string, deltaDays: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) + deltaDays * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

async function seedItemWithLoan(params: {
  itemName: string;
  stockTotal: number;
  loanCode: string;
  borrowDate: string;
  dueDate: string;
  status: "borrowed" | "pending_approval" | "returned" | "cancelled";
}) {
  const db = getDb();
  const [item] = await db
    .insert(inventoryItems)
    .values({
      name: params.itemName,
      category: "Elektronik",
      stockTotal: params.stockTotal,
      condition: "baik",
      active: true,
    })
    .returning();

  const [ticket] = await db
    .insert(tickets)
    .values({
      code: params.loanCode,
      publicToken: generatePublicTrackingToken(),
      service: "inventaris",
      status: params.status === "pending_approval" ? "baru" : "diproses",
      title: `Pinjam ${params.itemName}`,
      requesterName: "Peminjam Awal",
      requesterContact: "6281234560001",
      payload: { purpose: `Pinjam ${params.itemName}` },
      dueDate: params.dueDate,
    })
    .returning();

  const [loan] = await db
    .insert(loans)
    .values({
      ticketId: ticket!.id,
      borrowerName: "Peminjam Awal",
      borrowerContact: "6281234560001",
      department: "MEDFO",
      purpose: `Pinjam ${params.itemName}`,
      borrowDate: params.borrowDate,
      dueDate: params.dueDate,
      status: params.status,
    })
    .returning();

  await db.insert(loanItems).values({
    loanId: loan!.id,
    itemId: item!.id,
    qty: 1,
  });

  return { itemId: item!.id, loanId: loan!.id, ticketId: ticket!.id };
}

describe("F-05 — Overdue Unreturned Loans Keep Reserving Stock Until Returned", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("reserves stock on public catalog AND blocks bookings for today and future dates when a stock-1 item is overdue", async () => {
    const todayWib = getTodayWibDateString();
    const pastBorrow = addDaysIso(todayWib, -10);
    const pastDue = addDaysIso(todayWib, -3);
    const futureStart = addDaysIso(todayWib, 5);
    const futureEnd = addDaysIso(todayWib, 7);

    const seeded = await seedItemWithLoan({
      itemName: "Proyektor Tunggal F05",
      stockTotal: 1,
      loanCode: "INV-0501",
      borrowDate: pastBorrow,
      dueDate: pastDue,
      status: "borrowed",
    });

    // 1. Public catalog for TODAY must show stockReserved=1, stockAvailable=0
    const catalogTodayRes = await catalogGet(
      new NextRequest(
        `http://localhost:3000/api/inventory/catalog?borrowDate=${todayWib}&dueDate=${todayWib}`,
      ),
    );
    expect(catalogTodayRes.status).toBe(200);
    const catalogTodayBody = (await catalogTodayRes.json()) as {
      ok: boolean;
      items: Array<{ id: number; stockReserved: number; stockAvailable: number }>;
    };
    const itemToday = catalogTodayBody.items.find((i) => i.id === seeded.itemId);
    expect(itemToday?.stockReserved).toBe(1);
    expect(itemToday?.stockAvailable).toBe(0);

    // 2. Public catalog for FUTURE dates must ALSO show stockReserved=1, stockAvailable=0
    const catalogFutureRes = await catalogGet(
      new NextRequest(
        `http://localhost:3000/api/inventory/catalog?borrowDate=${futureStart}&dueDate=${futureEnd}`,
      ),
    );
    expect(catalogFutureRes.status).toBe(200);
    const catalogFutureBody = (await catalogFutureRes.json()) as {
      ok: boolean;
      items: Array<{ id: number; stockReserved: number; stockAvailable: number }>;
    };
    const itemFuture = catalogFutureBody.items.find((i) => i.id === seeded.itemId);
    expect(itemFuture?.stockReserved).toBe(1);
    expect(itemFuture?.stockAvailable).toBe(0);

    // 3. Another committee member trying to book TODAY must be rejected with 409
    const bookTodayRes = await loansPost(
      createNextRequest("http://localhost:3000/api/inventory/loans", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.51" },
        body: {
          department: "PSDM",
          purpose: "Rapat Hari Ini",
          borrowDate: todayWib,
          dueDate: todayWib,
          borrowerName: "Panitia Lain",
          borrowerContact: "081234567891",
          items: [{ itemId: seeded.itemId, qty: 1 }],
        },
      }),
    );
    expect(bookTodayRes.status).toBe(409);

    // 4. Another committee member trying to book FUTURE dates must ALSO be rejected with 409
    const bookFutureRes = await loansPost(
      createNextRequest("http://localhost:3000/api/inventory/loans", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.52" },
        body: {
          department: "HUMAS",
          purpose: "Acara Pekan Depan",
          borrowDate: futureStart,
          dueDate: futureEnd,
          borrowerName: "Panitia Masa Depan",
          borrowerContact: "081234567892",
          items: [{ itemId: seeded.itemId, qty: 1 }],
        },
      }),
    );
    expect(bookFutureRes.status).toBe(409);

    // 5. Once the overdue loan is actually returned, stock is released for today and future
    const returned = await adminUpdateLoanStatus({
      loanId: seeded.loanId,
      action: "mark_returned",
      adminId: 1,
      adminName: "Admin Inventaris",
    });
    expect(returned.ok).toBe(true);

    const catalogAfterRes = await catalogGet(
      new NextRequest(
        `http://localhost:3000/api/inventory/catalog?borrowDate=${futureStart}&dueDate=${futureEnd}`,
      ),
    );
    const catalogAfterBody = (await catalogAfterRes.json()) as {
      ok: boolean;
      items: Array<{ id: number; stockReserved: number; stockAvailable: number }>;
    };
    const itemAfter = catalogAfterBody.items.find((i) => i.id === seeded.itemId);
    expect(itemAfter?.stockReserved).toBe(0);
    expect(itemAfter?.stockAvailable).toBe(1);

    const bookAfterRes = await loansPost(
      createNextRequest("http://localhost:3000/api/inventory/loans", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.53" },
        body: {
          department: "HUMAS",
          purpose: "Acara Pekan Depan Setelah Kembali",
          borrowDate: futureStart,
          dueDate: futureEnd,
          borrowerName: "Panitia Masa Depan",
          borrowerContact: "081234567892",
          items: [{ itemId: seeded.itemId, qty: 1 }],
        },
      }),
    );
    expect(bookAfterRes.status).toBe(201);
  });

  it("still permits non-overlapping future bookings for on-time borrowed loans and ignores expired pending_approval", async () => {
    const todayWib = getTodayWibDateString();
    const tomorrow = addDaysIso(todayWib, 1);
    const dayAfter = addDaysIso(todayWib, 2);
    const dayThree = addDaysIso(todayWib, 3);

    // On-time active loan [today, tomorrow]
    const onTime = await seedItemWithLoan({
      itemName: "Speaker Tepat Waktu",
      stockTotal: 1,
      loanCode: "INV-0502",
      borrowDate: todayWib,
      dueDate: tomorrow,
      status: "borrowed",
    });

    // Future non-overlapping [day+2, day+3] must still be available & bookable
    const bookNonOverlap = await loansPost(
      createNextRequest("http://localhost:3000/api/inventory/loans", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.54" },
        body: {
          department: "MEDFO",
          purpose: "Kegiatan Non-Overlap",
          borrowDate: dayAfter,
          dueDate: dayThree,
          borrowerName: "Panitia Non-Overlap",
          borrowerContact: "081234567893",
          items: [{ itemId: onTime.itemId, qty: 1 }],
        },
      }),
    );
    expect(bookNonOverlap.status).toBe(201);

    // Expired pending_approval (never physically handed out) should NOT indefinitely block stock
    const expiredPending = await seedItemWithLoan({
      itemName: "Tripod Pending Lama",
      stockTotal: 1,
      loanCode: "INV-0503",
      borrowDate: addDaysIso(todayWib, -10),
      dueDate: addDaysIso(todayWib, -5),
      status: "pending_approval",
    });

    const bookPendingItem = await loansPost(
      createNextRequest("http://localhost:3000/api/inventory/loans", {
        method: "POST",
        headers: { "x-forwarded-for": "198.51.100.55" },
        body: {
          department: "MEDFO",
          purpose: "Pinjam Tripod",
          borrowDate: todayWib,
          dueDate: tomorrow,
          borrowerName: "Panitia Baru",
          borrowerContact: "081234567894",
          items: [{ itemId: expiredPending.itemId, qty: 1 }],
        },
      }),
    );
    expect(bookPendingItem.status).toBe(201);
  });
});
