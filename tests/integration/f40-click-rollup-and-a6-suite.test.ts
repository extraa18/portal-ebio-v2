import { beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  linkClicks,
  linkDailyStats,
  links,
  loans,
  telegramNotifications,
  tickets,
} from "@/db/schema";
import { setSettingValue } from "@/lib/settings";
import { DEFAULT_RETENTION_POLICY, runDataRetentionCleanup } from "@/modules/admin/retention";
import { getTodayWibDateString } from "@/modules/forms/validators";
import { PROOFS_BUCKET } from "@/modules/inventory/storage";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { getLinkAnalytics } from "@/modules/shortener/service";
import { resetAndSeedTestDb } from "../helpers/db";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

function subtractDaysIso(isoDate: string, days: number): string {
  const ms = Date.parse(`${isoDate}T00:00:00Z`) - days * 86_400_000;
  return new Date(ms).toISOString().slice(0, 10);
}

describe("F-40 — 12-Month Click Rollup (device/referrer breakdowns, midnight WIB boundary, exact totals & A6 2x idempotency)", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    testFetchMocks.resetAll();
    await setSettingValue({
      key: "retention_policy",
      value: { ...DEFAULT_RETENTION_POLICY, dryRunOnly: false },
    });
  });

  it("populates device_breakdown & referrer_breakdown, avoids mid-day unique_visitors double-count, and keeps total clicks identical before and after rollup", async () => {
    const db = getDb();
    const todayWib = getTodayWibDateString();
    const oldDayWib = subtractDaysIso(todayWib, 400);
    const boundaryDayWib = subtractDaysIso(todayWib, 365); // exact cutoff WIB date (must NOT be split mid-day!)
    const recentDayWib = subtractDaysIso(todayWib, 10);

    const [link] = await db
      .insert(links)
      .values({
        slug: "f40-rollup-test",
        targetUrl: "https://example.org/f40",
        title: "Uji Rollup F-40",
        clickCount: 8,
        active: true,
      })
      .returning();

    await db.insert(linkClicks).values([
      // Old day (400d ago): 4 clicks, 2 unique visitors (hash_a x3, hash_b x1)
      {
        linkId: link!.id,
        device: "mobile",
        referrer: "whatsapp",
        ipHash: "hash_a",
        clickedAt: new Date(`${oldDayWib}T02:00:00+07:00`),
      },
      {
        linkId: link!.id,
        device: "mobile",
        referrer: "whatsapp",
        ipHash: "hash_a",
        clickedAt: new Date(`${oldDayWib}T11:30:00+07:00`),
      },
      {
        linkId: link!.id,
        device: "desktop",
        referrer: "instagram",
        ipHash: "hash_a",
        clickedAt: new Date(`${oldDayWib}T19:00:00+07:00`),
      },
      {
        linkId: link!.id,
        device: "tablet",
        referrer: null,
        ipHash: "hash_b",
        clickedAt: new Date(`${oldDayWib}T22:15:00+07:00`),
      },
      // Exact boundary day (365d ago): SAME visitor at 01:00 WIB & 23:30 WIB -> must NOT be split mid-day!
      {
        linkId: link!.id,
        device: "mobile",
        referrer: "direct",
        ipHash: "hash_boundary",
        clickedAt: new Date(`${boundaryDayWib}T01:00:00+07:00`),
      },
      {
        linkId: link!.id,
        device: "mobile",
        referrer: "direct",
        ipHash: "hash_boundary",
        clickedAt: new Date(`${boundaryDayWib}T23:30:00+07:00`),
      },
      // Recent day (10d ago): 2 clicks
      {
        linkId: link!.id,
        device: "desktop",
        referrer: "direct",
        ipHash: "hash_recent_1",
        clickedAt: new Date(`${recentDayWib}T10:00:00+07:00`),
      },
      {
        linkId: link!.id,
        device: "desktop",
        referrer: "whatsapp",
        ipHash: "hash_recent_2",
        clickedAt: new Date(`${recentDayWib}T15:00:00+07:00`),
      },
    ]);

    const before = await getLinkAnalytics(link!.id, 30);
    expect(before?.trackedClicksTotal).toBe(8);

    // Dry-run must report strictly 4 old-day clicks (NOT 5 from splitting boundaryDayWib mid-day!)
    const dry = await runDataRetentionCleanup({ dryRun: true });
    expect(dry.rolledUpClicks).toBe(4);

    // Run 1: execute rollup
    const run1 = await runDataRetentionCleanup({ dryRun: false });
    expect(run1.rolledUpClicks).toBe(4);

    const dailyRows = await db
      .select()
      .from(linkDailyStats)
      .where(eq(linkDailyStats.linkId, link!.id));
    expect(dailyRows).toHaveLength(1);
    expect(dailyRows[0]?.statDate).toBe(oldDayWib);
    expect(dailyRows[0]?.totalClicks).toBe(4);
    expect(dailyRows[0]?.uniqueVisitors).toBe(2);
    expect(dailyRows[0]?.deviceBreakdown).toEqual({ mobile: 2, desktop: 1, tablet: 1 });
    expect(dailyRows[0]?.referrerBreakdown).toEqual({ whatsapp: 2, instagram: 1, direct: 1 });

    // Remaining raw clicks = 2 boundary day + 2 recent day = 4 (boundary day untouched as whole day!)
    const remainingRaw = await db.select().from(linkClicks).where(eq(linkClicks.linkId, link!.id));
    expect(remainingRaw).toHaveLength(4);

    // Total clicks, device totals, and referrer totals BEFORE and AFTER rollup MUST be identical!
    const after = await getLinkAnalytics(link!.id, 30);
    expect(after?.trackedClicksTotal).toBe(before?.trackedClicksTotal);
    expect(after?.devices).toEqual(before?.devices);
    expect(after?.topReferrers).toEqual(before?.topReferrers);

    // Run 2 immediately after Run 1 MUST be strictly idempotent
    const run2 = await runDataRetentionCleanup({ dryRun: false });
    expect(run2.rolledUpClicks).toBe(0);
    const afterRun2 = await getLinkAnalytics(link!.id, 30);
    expect(afterRun2?.trackedClicksTotal).toBe(8);
  });

  it("executes the complete A6 backdated retention dataset cleanly and is 100% idempotent on two consecutive runs", async () => {
    const db = getDb();

    // 1. Completed 7 months (~210d) ago -> anonymize PII & Telegram payload, keep non-PII
    const [t7mo] = await db
      .insert(tickets)
      .values({
        code: "SRT-4001",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "selesai",
        title: "Surat 7 Bulan",
        requesterName: "Ayu 7 Bulan",
        requesterContact: "6281234564001",
        payload: {
          departemen: "MEDFO",
          ditujukanUntuk: "Dosen Rahasia",
          namaPj: "Ayu 7 Bulan",
          keteranganTambahan: "WA 081234564001",
        },
        createdAt: sql`now() - interval '220 days'`,
        completedAt: sql`now() - interval '210 days'`,
      })
      .returning();

    // 2. Completed 25 months (~760d) ago -> purge ticket (and pre-purge photo if any)
    const [t25mo] = await db
      .insert(tickets)
      .values({
        code: "SRT-4002",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "selesai",
        title: "Surat 25 Bulan",
        requesterName: "Budi 25 Bulan",
        requesterContact: "6281234564002",
        payload: { departemen: "PSDM", namaPj: "Budi 25 Bulan" },
        createdAt: sql`now() - interval '770 days'`,
        completedAt: sql`now() - interval '760 days'`,
      })
      .returning();

    // 3. retain_permanently=true 25 months ago -> completely untouched!
    const [tRetain] = await db
      .insert(tickets)
      .values({
        code: "SRT-4003",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "selesai",
        title: "Surat Ditahan",
        requesterName: "Citra Ditahan",
        requesterContact: "6281234564003",
        payload: { departemen: "BPH", namaPj: "Citra Ditahan" },
        retainPermanently: true,
        createdAt: sql`now() - interval '770 days'`,
        completedAt: sql`now() - interval '760 days'`,
      })
      .returning();

    // 4. Active diproses ticket 25 months ago -> completely untouched!
    const [tActive] = await db
      .insert(tickets)
      .values({
        code: "SRT-4004",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "diproses",
        title: "Surat Masih Diproses",
        requesterName: "Doni Aktif",
        requesterContact: "6281234564004",
        payload: { departemen: "HUMAS", namaPj: "Doni Aktif" },
        createdAt: sql`now() - interval '770 days'`,
      })
      .returning();

    // 5. Loan returned 4 months (~120d) ago with proof photo + 7mo overdue_reminder + 1 orphan Storage file
    const [tLoan4mo] = await db
      .insert(tickets)
      .values({
        code: "INV-4005",
        publicToken: generatePublicTrackingToken(),
        service: "inventaris",
        status: "selesai",
        title: "Pinjam 4 Bulan",
        requesterName: "Eka 4 Bulan",
        requesterContact: "6281234564005",
        payload: { purpose: "Pinjam 4 Bulan", note: "Catatan pribadi" },
        createdAt: sql`now() - interval '130 days'`,
        completedAt: sql`now() - interval '120 days'`,
      })
      .returning();

    const photo4mo = "proofs/a6-4mo-proof.jpg";
    const recentValidPhoto = "proofs/a6-recent-valid-proof.jpg";
    const orphanFile = "proofs/a6-orphan-leftover.jpg";
    const hours48Ago = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    testFetchMocks.storage.putFile(PROOFS_BUCKET, photo4mo, undefined, undefined, hours48Ago);
    testFetchMocks.storage.putFile(
      PROOFS_BUCKET,
      recentValidPhoto,
      undefined,
      undefined,
      hours48Ago,
    );
    testFetchMocks.storage.putFile(PROOFS_BUCKET, orphanFile, undefined, undefined, hours48Ago);

    await db.insert(loans).values({
      ticketId: tLoan4mo!.id,
      borrowerName: "Eka 4 Bulan",
      borrowerContact: "6281234564005",
      purpose: "Pinjam 4 Bulan",
      borrowDate: "2026-08-01",
      dueDate: "2026-08-05",
      status: "returned",
      returnedAt: sql`now() - interval '120 days'`,
      returnPhotoPath: photo4mo,
      note: "Catatan pribadi",
      returnConditionNote: "Kembali oleh Eka",
    });

    // Recent returned loan with referenced proof photo (satisfies F-12 safeguard b non-empty DB ref set)
    const [tLoanRecent] = await db
      .insert(tickets)
      .values({
        code: "INV-4006",
        publicToken: generatePublicTrackingToken(),
        service: "inventaris",
        status: "selesai",
        title: "Pinjam Terbaru Valid",
        requesterName: "Fani Terbaru",
        requesterContact: "6281234564006",
        payload: { purpose: "Pinjam Terbaru Valid" },
        createdAt: sql`now() - interval '5 days'`,
        completedAt: sql`now() - interval '3 days'`,
      })
      .returning();

    await db.insert(loans).values({
      ticketId: tLoanRecent!.id,
      borrowerName: "Fani Terbaru",
      borrowerContact: "6281234564006",
      purpose: "Pinjam Terbaru Valid",
      borrowDate: "2026-12-08",
      dueDate: "2026-12-10",
      status: "returned",
      returnedAt: sql`now() - interval '3 days'`,
      returnPhotoPath: recentValidPhoto,
    });

    await db.insert(telegramNotifications).values({
      ticketId: null,
      notificationType: "overdue_reminder",
      chatId: "-1001111111111",
      payloadHtml: "<b>OLD OVERDUE</b>",
      status: "sent",
      sentAt: sql`now() - interval '210 days'`,
      createdAt: sql`now() - interval '210 days'`,
    });

    // Run 1: execute full pipeline
    const run1 = await runDataRetentionCleanup({ dryRun: false });
    expect(run1.anonymizedTickets).toBe(2); // t7mo + t25mo
    expect(run1.purgedTelegramNotifications).toBe(1);
    expect(run1.deletedReturnPhotos).toBe(1);
    expect(run1.reconciledOrphanPhotos).toBe(1);
    expect(run1.purgedTickets).toBe(1); // t25mo only

    // Verify 7-month ticket stripped ALL audited PII fields while keeping non-PII
    const [t7After] = await db.select().from(tickets).where(eq(tickets.id, t7mo!.id));
    expect(t7After?.requesterName).toBeNull();
    expect(t7After?.requesterContact).toBeNull();
    expect(t7After?.payload).toEqual({ departemen: "MEDFO" });

    // Verify retained & active tickets untouched
    expect(
      (await db.select().from(tickets).where(eq(tickets.id, tRetain!.id)))[0]?.requesterName,
    ).toBe("Citra Ditahan");
    expect(
      (await db.select().from(tickets).where(eq(tickets.id, tActive!.id)))[0]?.requesterName,
    ).toBe("Doni Aktif");
    expect((await db.select().from(tickets).where(eq(tickets.id, t25mo!.id))).length).toBe(0);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, photo4mo)).toBe(false);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, orphanFile)).toBe(false);

    // Run 2 immediately after Run 1: EVERY single counter MUST be 0 (strictly idempotent!)
    const run2 = await runDataRetentionCleanup({ dryRun: false });
    expect(run2.anonymizedTickets).toBe(0);
    expect(run2.anonymizedTelegramNotifications).toBe(0);
    expect(run2.purgedTelegramNotifications).toBe(0);
    expect(run2.deletedReturnPhotos).toBe(0);
    expect(run2.reconciledOrphanPhotos).toBe(0);
    expect(run2.rolledUpClicks).toBe(0);
    expect(run2.purgedTickets).toBe(0);
  });
});
