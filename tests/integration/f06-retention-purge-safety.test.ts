import { beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { PUT as adminSettingsPut } from "@/app/api/admin/settings/route";
import { getDb } from "@/db";
import { loans, tickets } from "@/db/schema";
import { setSettingValue } from "@/lib/settings";
import { DEFAULT_RETENTION_POLICY, runDataRetentionCleanup } from "@/modules/admin/retention";
import { getAllEditableSettings } from "@/modules/admin/service";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest } from "../helpers/http";

describe("F-06 / D6 — Safe Ticket Purge (completed_at anchor, active loan guard & policy validation)", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    await setSettingValue({
      key: "retention_policy",
      value: { ...DEFAULT_RETENTION_POLICY, dryRunOnly: false },
    });
  });

  it("anchors purge strictly on completed_at (not created_at), preserves retain_permanently=true, and NEVER purges tickets with borrowed/pending_approval loans", async () => {
    const db = getDb();

    // 1. Created 800d ago, completed ONLY 30d ago -> MUST NOT be purged!
    const [recentlyCompleted] = await db
      .insert(tickets)
      .values({
        code: "SRT-0601",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "selesai",
        title: "Tiket Lama Baru Selesai",
        requesterName: "Raka",
        requesterContact: "6281234560601",
        payload: { perihal: "Uji completed_at" },
        retainPermanently: false,
        createdAt: sql`now() - interval '800 days'`,
        completedAt: sql`now() - interval '30 days'`,
      })
      .returning();

    // 2. Terminal ticket completed 800d ago BUT linked loan is still `borrowed` -> MUST NOT be purged!
    const [withBorrowedLoan] = await db
      .insert(tickets)
      .values({
        code: "INV-0602",
        publicToken: generatePublicTrackingToken(),
        service: "inventaris",
        status: "selesai",
        title: "Tiket Legacy Pinjaman Belum Kembali",
        requesterName: "Dina",
        requesterContact: "6281234560602",
        payload: { purpose: "Legacy desync" },
        retainPermanently: false,
        createdAt: sql`now() - interval '800 days'`,
        completedAt: sql`now() - interval '780 days'`,
      })
      .returning();

    await db.insert(loans).values({
      ticketId: withBorrowedLoan!.id,
      borrowerName: "Dina",
      borrowerContact: "6281234560602",
      purpose: "Legacy desync",
      borrowDate: "2024-06-01",
      dueDate: "2024-06-05",
      status: "borrowed",
    });

    // 3. Terminal ticket completed 800d ago with `pending_approval` loan -> MUST NOT be purged!
    const [withPendingLoan] = await db
      .insert(tickets)
      .values({
        code: "INV-0603",
        publicToken: generatePublicTrackingToken(),
        service: "inventaris",
        status: "dibatalkan",
        title: "Tiket Legacy Pending Approval",
        requesterName: "Eko",
        requesterContact: "6281234560603",
        payload: { purpose: "Legacy pending" },
        retainPermanently: false,
        createdAt: sql`now() - interval '800 days'`,
        completedAt: sql`now() - interval '780 days'`,
      })
      .returning();

    await db.insert(loans).values({
      ticketId: withPendingLoan!.id,
      borrowerName: "Eko",
      borrowerContact: "6281234560603",
      purpose: "Legacy pending",
      borrowDate: "2024-06-01",
      dueDate: "2024-06-05",
      status: "pending_approval",
    });

    // 4. Terminal ticket completed 800d ago with retainPermanently=true -> MUST NOT be purged!
    const [retained] = await db
      .insert(tickets)
      .values({
        code: "SRT-0604",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "selesai",
        title: "Arsip Penting Ditahan",
        requesterName: "Fajar",
        requesterContact: "6281234560604",
        payload: { perihal: "Ditahan" },
        retainPermanently: true,
        createdAt: sql`now() - interval '800 days'`,
        completedAt: sql`now() - interval '780 days'`,
      })
      .returning();

    // 5. Truly eligible terminal ticket: completed 780d ago, no active loan, retainPermanently=false -> MUST be purged!
    const [eligiblePurge] = await db
      .insert(tickets)
      .values({
        code: "SRT-0605",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "ditolak",
        title: "Tiket Ditolak 780 Hari Lalu",
        requesterName: "Gita",
        requesterContact: "6281234560605",
        payload: { perihal: "Layak hapus" },
        retainPermanently: false,
        createdAt: sql`now() - interval '790 days'`,
        completedAt: sql`now() - interval '780 days'`,
      })
      .returning();

    const dry = await runDataRetentionCleanup({ dryRun: true });
    expect(dry.purgedTickets).toBe(1);

    const actual = await runDataRetentionCleanup({ dryRun: false });
    expect(actual.purgedTickets).toBe(1);

    // Verify survivors vs purged
    expect(
      (await db.select().from(tickets).where(eq(tickets.id, recentlyCompleted!.id))).length,
    ).toBe(1);
    expect(
      (await db.select().from(tickets).where(eq(tickets.id, withBorrowedLoan!.id))).length,
    ).toBe(1);
    expect(
      (await db.select().from(tickets).where(eq(tickets.id, withPendingLoan!.id))).length,
    ).toBe(1);
    expect((await db.select().from(tickets).where(eq(tickets.id, retained!.id))).length).toBe(1);
    expect((await db.select().from(tickets).where(eq(tickets.id, eligiblePurge!.id))).length).toBe(
      0,
    );
  });

  it("rejects retention_policy settings where ticketRetentionDays is shorter than contactAnonymizeAfterDays or returnPhotoRetentionDays", async () => {
    asAdmin();
    const current = await getAllEditableSettings();

    // Case A: ticketRetentionDays (60) < contactAnonymizeAfterDays (180) -> MUST reject 400
    const badContactRes = await adminSettingsPut(
      createNextRequest("http://localhost:3000/api/admin/settings", {
        method: "PUT",
        body: {
          ...current,
          retention_policy: {
            ticketRetentionDays: 60,
            contactAnonymizeAfterDays: 180,
            returnPhotoRetentionDays: 30,
            rawClickRetentionDays: 365,
          },
        },
      }),
    );
    expect(badContactRes.status).toBe(400);

    // Case B: ticketRetentionDays (60) < returnPhotoRetentionDays (90) -> MUST reject 400
    const badPhotoRes = await adminSettingsPut(
      createNextRequest("http://localhost:3000/api/admin/settings", {
        method: "PUT",
        body: {
          ...current,
          retention_policy: {
            ticketRetentionDays: 60,
            contactAnonymizeAfterDays: 30,
            returnPhotoRetentionDays: 90,
            rawClickRetentionDays: 365,
          },
        },
      }),
    );
    expect(badPhotoRes.status).toBe(400);

    // Case C: valid ordering (ticketRetentionDays >= both) -> MUST succeed 200
    const validRes = await adminSettingsPut(
      createNextRequest("http://localhost:3000/api/admin/settings", {
        method: "PUT",
        body: {
          ...current,
          retention_policy: {
            ticketRetentionDays: 365,
            contactAnonymizeAfterDays: 180,
            returnPhotoRetentionDays: 90,
            rawClickRetentionDays: 365,
          },
        },
      }),
    );
    expect(validRes.status).toBe(200);
  });
});
