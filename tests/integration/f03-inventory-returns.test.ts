import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { PATCH as adminLoanPatch } from "@/app/api/admin/inventory/loans/[id]/route";
import { POST as publicReturnPost } from "@/app/api/inventory/returns/route";
import { getDb } from "@/db";
import { inventoryItems, loanItems, loans, rateLimits, ticketEvents, tickets } from "@/db/schema";
import { adminUpdateLoanStatus } from "@/modules/inventory/service";
import { PROOFS_BUCKET } from "@/modules/inventory/storage";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

function makeValidJpegFile(name = "bukti.jpg"): File {
  const bytes = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
    0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
    0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
    0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20,
    0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27,
    0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
    0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x08, 0xff, 0xc4, 0x00, 0x14,
    0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    0x00, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0x00, 0xff, 0xd9,
  ]);
  return new File([bytes], name, { type: "image/jpeg" });
}

async function seedBorrowedLoan(params: {
  code: string;
  contact?: string;
  status?: "borrowed" | "returned" | "cancelled" | "pending_approval";
}) {
  const db = getDb();
  const [item] = await db
    .insert(inventoryItems)
    .values({
      name: `Proyektor ${params.code}`,
      category: "Elektronik",
      stockTotal: 2,
      condition: "baik",
      active: true,
    })
    .returning();

  const [ticket] = await db
    .insert(tickets)
    .values({
      code: params.code,
      publicToken: generatePublicTrackingToken(),
      service: "inventaris",
      status: params.status === "returned" ? "selesai" : "diproses",
      title: `Peminjaman ${params.code}`,
      requesterName: "Peminjam F03",
      requesterContact: params.contact ?? "6281234567890",
      payload: { purpose: `Peminjaman ${params.code}` },
    })
    .returning();

  const [loan] = await db
    .insert(loans)
    .values({
      ticketId: ticket!.id,
      borrowerName: "Peminjam F03",
      borrowerContact: params.contact ?? "6281234567890",
      purpose: `Peminjaman ${params.code}`,
      borrowDate: "2026-12-10",
      dueDate: "2026-12-15",
      status: params.status ?? "borrowed",
    })
    .returning();

  await db.insert(loanItems).values({
    loanId: loan!.id,
    itemId: item!.id,
    qty: 1,
  });

  return { loanId: loan!.id, ticketId: ticket!.id, ticketCode: ticket!.code };
}

function makeReturnRequest(params: {
  loanId?: number;
  ticketCode?: string;
  phoneLast4?: string;
  ip: string;
  note?: string;
}): NextRequest {
  const formData = new FormData();
  if (params.loanId !== undefined) formData.set("loanId", String(params.loanId));
  if (params.ticketCode !== undefined) formData.set("ticketCode", params.ticketCode);
  if (params.phoneLast4 !== undefined) formData.set("phoneLast4", params.phoneLast4);
  if (params.note !== undefined) formData.set("returnConditionNote", params.note);
  formData.set("photo", makeValidJpegFile());

  return new NextRequest("http://localhost:3000/api/inventory/returns", {
    method: "POST",
    body: formData,
    headers: { "x-forwarded-for": params.ip },
  });
}

describe("F-03 — Return Owner Verification (D2), No-Leak Errors, Zero Orphans & 20-Round Concurrency", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    testFetchMocks.resetAll();
  });

  it("enforces INV-XXXX + last 4 WA digits before uploading photo and does NOT leak ticket existence", async () => {
    const seeded = await seedBorrowedLoan({
      code: "INV-0301",
      contact: "6281234567890",
    });

    // 1. Old sabotage attack: loanId only, missing ticketCode & phoneLast4 -> MUST reject before upload
    const noVerifyRes = await publicReturnPost(
      makeReturnRequest({ loanId: seeded.loanId, ip: "198.51.100.1" }),
    );
    expect(noVerifyRes.status).toBe(400);
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(0);

    // 2. Correct ticketCode, WRONG 4 digits -> MUST reject BEFORE upload
    const wrongDigitsRes = await publicReturnPost(
      makeReturnRequest({
        loanId: seeded.loanId,
        ticketCode: "INV-0301",
        phoneLast4: "0000",
        ip: "198.51.100.2",
      }),
    );
    const wrongDigitsBody = (await wrongDigitsRes.json()) as { ok: boolean; message: string };
    expect(wrongDigitsRes.status).toBe(400);
    expect(wrongDigitsBody.ok).toBe(false);
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(0);

    // 3. Non-existent ticketCode -> MUST return IDENTICAL status and message (anti-enumeration)
    const missingCodeRes = await publicReturnPost(
      makeReturnRequest({
        loanId: seeded.loanId,
        ticketCode: "INV-9999",
        phoneLast4: "7890",
        ip: "198.51.100.3",
      }),
    );
    const missingCodeBody = (await missingCodeRes.json()) as { ok: boolean; message: string };
    expect(missingCodeRes.status).toBe(wrongDigitsRes.status);
    expect(missingCodeBody.message).toBe(wrongDigitsBody.message);
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(0);

    // 4. Random/non-existent loanId -> MUST return IDENTICAL status and message, 0 uploads
    const randomLoanRes = await publicReturnPost(
      makeReturnRequest({
        loanId: 987654,
        ticketCode: "INV-0301",
        phoneLast4: "7890",
        ip: "198.51.100.4",
      }),
    );
    const randomLoanBody = (await randomLoanRes.json()) as { ok: boolean; message: string };
    expect(randomLoanRes.status).toBe(wrongDigitsRes.status);
    expect(randomLoanBody.message).toBe(wrongDigitsBody.message);
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(0);

    // 5. Already-returned loan -> MUST also return IDENTICAL status and message, 0 uploads
    const alreadyReturned = await seedBorrowedLoan({
      code: "INV-0302",
      contact: "6281234561111",
      status: "returned",
    });
    const returnedRes = await publicReturnPost(
      makeReturnRequest({
        loanId: alreadyReturned.loanId,
        ticketCode: "INV-0302",
        phoneLast4: "1111",
        ip: "198.51.100.5",
      }),
    );
    const returnedBody = (await returnedRes.json()) as { ok: boolean; message: string };
    expect(returnedRes.status).toBe(wrongDigitsRes.status);
    expect(returnedBody.message).toBe(wrongDigitsBody.message);
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(0);

    // Loan INV-0301 must still be borrowed untouched
    const db = getDb();
    const [loanAfter] = await db.select().from(loans).where(eq(loans.id, seeded.loanId)).limit(1);
    expect(loanAfter?.status).toBe("borrowed");
  });

  it("enforces D2 5-failed-attempt lockout per ticket AND per IP, works without loanId, and does not list other loans in return UI", async () => {
    // 1. Static check: Return tab UI must NOT display a list of other people's loans (`activeLoansForReturn`)
    const portalSource = fs.readFileSync(
      path.resolve("src/components/inventory/inventory-portal.tsx"),
      "utf8",
    );
    expect(portalSource).not.toContain("activeLoansForReturn");

    // 2. Per-ticket lockout across 5 DIFFERENT IPs (brute-force protection for 4-digit PIN)
    const seededA = await seedBorrowedLoan({
      code: "INV-0311",
      contact: "6281234561234",
    });

    for (let attempt = 1; attempt <= 5; attempt++) {
      const res = await publicReturnPost(
        makeReturnRequest({
          ticketCode: "INV-0311",
          phoneLast4: `000${attempt}`,
          ip: `198.51.101.${attempt}`,
        }),
      );
      expect(res.status, `attempt ${attempt} should fail verification with 400`).toBe(400);
    }

    // 6th attempt from a brand new IP — EVEN WITH CORRECT 4 DIGITS — must be temporarily locked (429)
    const lockedTicketRes = await publicReturnPost(
      makeReturnRequest({
        ticketCode: "INV-0311",
        phoneLast4: "1234",
        ip: "198.51.101.99",
      }),
    );
    expect(lockedTicketRes.status).toBe(429);
    expect(lockedTicketRes.headers.get("retry-after")).toBeTruthy();
    const lockedBody = (await lockedTicketRes.json()) as { ok: boolean; message: string };
    expect(lockedBody.ok).toBe(false);
    // Lockout message must clearly state 15-minute duration AND actionable guidance (PJ Inventaris / Admin)
    expect(lockedBody.message).toMatch(/15\s*menit/i);
    expect(lockedBody.message).toMatch(/PJ Inventaris|Admin/i);
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(0);

    // While lockout is active on INV-0311, admin MUST still be able to mark it returned manually via /api/admin/inventory/loans/[id]
    asAdmin();
    const manualReturnRes = await adminLoanPatch(
      createNextRequest(`http://localhost:3000/api/admin/inventory/loans/${seededA.loanId}`, {
        method: "PATCH",
        body: { action: "mark_returned", note: "Dikonfirmasi manual saat lockout D2 aktif" },
      }),
      { params: Promise.resolve({ id: String(seededA.loanId) }) },
    );
    expect(manualReturnRes.status).toBe(200);
    const dbCheckLock = getDb();
    const [loanAManual] = await dbCheckLock
      .select()
      .from(loans)
      .where(eq(loans.id, seededA.loanId))
      .limit(1);
    const [ticketAManual] = await dbCheckLock
      .select()
      .from(tickets)
      .where(eq(tickets.id, seededA.ticketId))
      .limit(1);
    expect(loanAManual?.status).toBe("returned");
    expect(ticketAManual?.status).toBe("selesai");

    // 3. Per-IP lockout is 30 failed attempts / 15 min (CGNAT / campus Wi-Fi friendly, DEC-024),
    // while per-ticket lockout remains strictly 5 / 15 min.
    const campusNatIp = "198.51.102.77";
    for (let i = 1; i <= 5; i++) {
      const res = await publicReturnPost(
        makeReturnRequest({
          ticketCode: `INV-880${i}`,
          phoneLast4: "9999",
          ip: campusNatIp,
        }),
      );
      expect(res.status).toBe(400);
    }

    // After 5 failures on OTHER tickets, a legitimate student sharing the same campus NAT IP must NOT be locked
    const seededCampusPeer = await seedBorrowedLoan({
      code: "INV-0313",
      contact: "6281234564321",
    });
    const peerRes = await publicReturnPost(
      makeReturnRequest({
        ticketCode: "INV-0313",
        phoneLast4: "4321",
        ip: campusNatIp,
      }),
    );
    expect(peerRes.status).toBe(200);
    expect(seededCampusPeer.loanId).toBeGreaterThan(0);

    // Exhaust remaining 25 failed attempts from campusNatIp (total 30 failures) -> 31st attempt MUST be 429
    for (let i = 6; i <= 30; i++) {
      const res = await publicReturnPost(
        makeReturnRequest({
          ticketCode: `INV-${String(8800 + i)}`,
          phoneLast4: "9999",
          ip: campusNatIp,
        }),
      );
      expect(res.status, `failure #${i} should be 400`).toBe(400);
    }

    const seededB = await seedBorrowedLoan({
      code: "INV-0312",
      contact: "6281234565678",
    });
    const lockedIpRes = await publicReturnPost(
      makeReturnRequest({
        ticketCode: "INV-0312",
        phoneLast4: "5678",
        ip: campusNatIp,
      }),
    );
    expect(lockedIpRes.status).toBe(429);
    // Only the 1 legitimate peer return above uploaded a photo; none of the 30 failed/locked attempts uploaded
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(1);

    // 4. Legitimate borrower from a clean IP can return INV-0312 using ONLY ticketCode + phoneLast4 (no loanId!)
    const legitRes = await publicReturnPost(
      makeReturnRequest({
        ticketCode: "INV-0312",
        phoneLast4: "5678",
        ip: "198.51.103.10",
      }),
    );
    expect(legitRes.status).toBe(200);
    const db = getDb();
    const [loanB] = await db.select().from(loans).where(eq(loans.id, seededB.loanId)).limit(1);
    expect(loanB?.status).toBe("returned");
  });

  it("handles 10 concurrent valid return requests with exactly 1 success, 0 duplicate events, and 0 orphan files across 20 consecutive rounds", async () => {
    const db = getDb();

    for (let round = 1; round <= 20; round++) {
      testFetchMocks.storage.reset();
      // Reset hourly global upload bucket between synthetic stress rounds (20 rounds x 10 = 200 calls > 60/hr F-16 default)
      await db.delete(rateLimits).where(eq(rateLimits.key, "global:uploads:hour:all"));
      const code = `INV-${String(1000 + round).padStart(4, "0")}`;
      const seeded = await seedBorrowedLoan({ code, contact: "6281234567890" });

      const responses = await Promise.all(
        Array.from({ length: 10 }, (_, idx) =>
          publicReturnPost(
            makeReturnRequest({
              loanId: seeded.loanId,
              ticketCode: code,
              phoneLast4: "7890",
              ip: `203.0.113.${(round * 10 + idx) % 250 || 1}`,
              note: `Putaran ${round} req ${idx}`,
            }),
          ),
        ),
      );

      const statuses = responses.map((r) => r.status);
      const okCount = statuses.filter((s) => s === 200).length;
      const rejectCount = statuses.filter((s) => s !== 200).length;

      expect(okCount, `round ${round}: exactly 1 of 10 concurrent returns must succeed`).toBe(1);
      expect(rejectCount, `round ${round}: exactly 9 of 10 must be rejected`).toBe(9);

      // Verify DB consistency: 1 event only, loan returned, ticket selesai
      const [loanRow] = await db.select().from(loans).where(eq(loans.id, seeded.loanId)).limit(1);
      const [ticketRow] = await db
        .select()
        .from(tickets)
        .where(eq(tickets.id, seeded.ticketId))
        .limit(1);
      const events = await db
        .select()
        .from(ticketEvents)
        .where(eq(ticketEvents.ticketId, seeded.ticketId));

      expect(loanRow?.status, `round ${round}: loan status`).toBe("returned");
      expect(loanRow?.returnPhotoPath, `round ${round}: photo path saved`).toBeTruthy();
      expect(ticketRow?.status, `round ${round}: ticket status`).toBe("selesai");
      expect(ticketRow?.completedAt, `round ${round}: completedAt populated`).not.toBeNull();
      expect(events, `round ${round}: exactly 1 event (0 duplicate events)`).toHaveLength(1);

      // Verify Storage cleanliness: EXACTLY 1 file exists and matches loanRow.returnPhotoPath (0 orphans)
      const storedFiles = testFetchMocks.storage.listFiles(PROOFS_BUCKET);
      expect(storedFiles, `round ${round}: exactly 1 proof file in Storage (0 orphans)`).toEqual([
        loanRow!.returnPhotoPath!,
      ]);
    }
  }, 60_000);

  it("serializes admin mark_returned vs cancel and public return vs admin cancel with exactly 1 winner & 0 orphans across 20 consecutive rounds", async () => {
    const db = getDb();

    for (let round = 1; round <= 20; round++) {
      // Part A: Admin mark_returned vs Admin cancel
      const codeA = `INV-${String(2000 + round).padStart(4, "0")}`;
      const loanA = await seedBorrowedLoan({ code: codeA, contact: "6281234562222" });

      const [markRes, cancelRes] = await Promise.all([
        adminUpdateLoanStatus({
          loanId: loanA.loanId,
          action: "mark_returned",
          adminId: 1,
          adminName: "Admin A",
        }),
        adminUpdateLoanStatus({
          loanId: loanA.loanId,
          action: "cancel",
          adminId: 1,
          adminName: "Admin B",
        }),
      ]);

      const winnersA = [markRes, cancelRes].filter((r) => r.ok);
      expect(winnersA, `round ${round} (admin vs admin): exactly 1 winner`).toHaveLength(1);

      const [loanARow] = await db.select().from(loans).where(eq(loans.id, loanA.loanId)).limit(1);
      const [ticketARow] = await db
        .select()
        .from(tickets)
        .where(eq(tickets.id, loanA.ticketId))
        .limit(1);
      const eventsA = await db
        .select()
        .from(ticketEvents)
        .where(eq(ticketEvents.ticketId, loanA.ticketId));

      expect(eventsA, `round ${round} (admin vs admin): 1 event only`).toHaveLength(1);
      if (loanARow?.status === "returned") {
        expect(ticketARow?.status).toBe("selesai");
      } else {
        expect(loanARow?.status).toBe("cancelled");
        expect(ticketARow?.status).toBe("dibatalkan");
      }

      // Part B: Public return (with upload) vs Admin cancel
      testFetchMocks.storage.reset();
      const codeB = `INV-${String(3000 + round).padStart(4, "0")}`;
      const loanB = await seedBorrowedLoan({ code: codeB, contact: "6281234563333" });

      const [pubRes, adminCancelRes] = await Promise.all([
        publicReturnPost(
          makeReturnRequest({
            loanId: loanB.loanId,
            ticketCode: codeB,
            phoneLast4: "3333",
            ip: `198.51.100.${(round + 50) % 250 || 1}`,
          }),
        ),
        adminUpdateLoanStatus({
          loanId: loanB.loanId,
          action: "cancel",
          adminId: 1,
          adminName: "Admin B",
        }),
      ]);

      const pubWon = pubRes.status === 200;
      const cancelWon = adminCancelRes.ok;
      expect(
        Number(pubWon) + Number(cancelWon),
        `round ${round} (public vs cancel): exactly 1 winner`,
      ).toBe(1);

      const [loanBRow] = await db.select().from(loans).where(eq(loans.id, loanB.loanId)).limit(1);
      const storedFilesB = testFetchMocks.storage.listFiles(PROOFS_BUCKET);
      if (cancelWon) {
        expect(loanBRow?.status).toBe("cancelled");
        expect(storedFilesB, `round ${round}: cancel won -> 0 orphan proof files`).toHaveLength(0);
      } else {
        expect(loanBRow?.status).toBe("returned");
        expect(storedFilesB, `round ${round}: public won -> exactly 1 proof file`).toEqual([
          loanBRow!.returnPhotoPath!,
        ]);
      }
    }
  }, 60_000);
});
