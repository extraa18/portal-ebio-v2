import { beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { POST as adminRetentionRunPost } from "@/app/api/admin/retention/run/route";
import { GET as cronRetentionGet } from "@/app/api/cron/retention/route";
import { getDb } from "@/db";
import { linkClicks, linkDailyStats, links, loans, tickets } from "@/db/schema";
import { PROOFS_BUCKET } from "@/modules/inventory/storage";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

const CRON_SECRET = "test_cron_secret_at_least_32_characters_long";

async function seedBackdatedRetentionFixtures() {
  const db = getDb();

  // 1. Completed ticket 200 days ago -> eligible for contact anonymization (> 180d)
  const [tAnon] = await db
    .insert(tickets)
    .values({
      code: "SRT-3901",
      service: "surat",
      status: "selesai",
      title: "Surat 200 Hari",
      requesterName: "Andi Lama",
      requesterContact: "6281234563901",
      payload: { namaPj: "Andi Lama", kontakPj: "6281234563901", perihal: "Surat" },
      createdAt: sql`now() - interval '210 days'`,
      completedAt: sql`now() - interval '200 days'`,
    })
    .returning();

  // 2. Returned loan 120 days ago with proof photo -> eligible for photo deletion (> 90d)
  const [tPhoto] = await db
    .insert(tickets)
    .values({
      code: "INV-3902",
      service: "inventaris",
      status: "selesai",
      title: "Pinjam 120 Hari",
      requesterName: "Sari Foto",
      requesterContact: "6281234563902",
      payload: { purpose: "Pinjam 120 Hari" },
      createdAt: sql`now() - interval '130 days'`,
      completedAt: sql`now() - interval '120 days'`,
    })
    .returning();

  const photoPath = "proofs/f39-dryrun-photo.jpg";
  testFetchMocks.storage.putFile(PROOFS_BUCKET, photoPath);
  const [loanPhoto] = await db
    .insert(loans)
    .values({
      ticketId: tPhoto!.id,
      borrowerName: "Sari Foto",
      borrowerContact: "6281234563902",
      purpose: "Pinjam 120 Hari",
      borrowDate: "2026-08-01",
      dueDate: "2026-08-05",
      status: "returned",
      returnedAt: sql`now() - interval '120 days'`,
      returnPhotoPath: photoPath,
    })
    .returning();

  // 3. Old completed ticket 800 days ago -> eligible for ticket purge (> 730d) AND anonymization
  const [tPurge] = await db
    .insert(tickets)
    .values({
      code: "SRT-3903",
      service: "surat",
      status: "selesai",
      title: "Surat 800 Hari",
      requesterName: "Budi Purge",
      requesterContact: "6281234563903",
      payload: { namaPj: "Budi Purge", perihal: "Arsip" },
      createdAt: sql`now() - interval '800 days'`,
      completedAt: sql`now() - interval '790 days'`,
    })
    .returning();

  // 4. Old raw clicks 400 days ago -> eligible for click rollup (> 365d)
  const [link] = await db
    .insert(links)
    .values({
      slug: "f39-dryrun-link",
      targetUrl: "https://example.org/f39",
      title: "Uji DryRun Klik",
      clickCount: 3,
      active: true,
    })
    .returning();

  await db.insert(linkClicks).values([
    {
      linkId: link!.id,
      device: "mobile",
      referrer: "whatsapp",
      ipHash: "hash_a",
      clickedAt: sql`now() - interval '400 days'`,
    },
    {
      linkId: link!.id,
      device: "desktop",
      referrer: "direct",
      ipHash: "hash_b",
      clickedAt: sql`now() - interval '400 days'`,
    },
    {
      linkId: link!.id,
      device: "mobile",
      referrer: "whatsapp",
      ipHash: "hash_a",
      clickedAt: sql`now() - interval '400 days'`,
    },
  ]);

  return {
    tAnon: tAnon!,
    tPhoto: tPhoto!,
    loanPhoto: loanPhoto!,
    photoPath,
    tPurge: tPurge!,
    link: link!,
  };
}

describe("F-39 — Retention Dry-Run Mode (Cron & Admin API)", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    testFetchMocks.resetAll();
  });

  it("reports exact counts that WOULD be processed via GET /api/cron/retention?dryRun=true and POST /api/admin/retention/run {dryRun:true} WITHOUT modifying any data or Storage", async () => {
    const seeded = await seedBackdatedRetentionFixtures();

    // 1. Test cron dryRun=true
    const cronRes = await cronRetentionGet(
      createNextRequest("http://localhost:3000/api/cron/retention?dryRun=true", {
        method: "GET",
        headers: { authorization: `Bearer ${CRON_SECRET}` },
      }),
    );
    expect(cronRes.status).toBe(200);
    const cronBody = (await cronRes.json()) as {
      ok: boolean;
      dryRun?: boolean;
      summary: {
        dryRun?: boolean;
        anonymizedTickets: number;
        deletedReturnPhotos: number;
        rolledUpClicks: number;
        purgedTickets: number;
      };
    };
    expect(cronBody.ok).toBe(true);
    expect(cronBody.summary.dryRun).toBe(true);
    expect(cronBody.summary.anonymizedTickets).toBe(2); // tAnon + tPurge
    expect(cronBody.summary.deletedReturnPhotos).toBe(1);
    expect(cronBody.summary.rolledUpClicks).toBe(3);
    expect(cronBody.summary.purgedTickets).toBe(1);

    // 2. Test admin manual dryRun=true — counts must be IDENTICAL (nothing changed on previous dryRun!)
    asAdmin();
    const adminDryRes = await adminRetentionRunPost(
      createNextRequest("http://localhost:3000/api/admin/retention/run", {
        method: "POST",
        body: { dryRun: true },
      }),
    );
    expect(adminDryRes.status).toBe(200);
    const adminDryBody = (await adminDryRes.json()) as {
      ok: boolean;
      dryRun?: boolean;
      summary: {
        dryRun?: boolean;
        anonymizedTickets: number;
        deletedReturnPhotos: number;
        rolledUpClicks: number;
        purgedTickets: number;
      };
    };
    expect(adminDryBody.summary.dryRun).toBe(true);
    expect(adminDryBody.summary.anonymizedTickets).toBe(2);
    expect(adminDryBody.summary.deletedReturnPhotos).toBe(1);
    expect(adminDryBody.summary.rolledUpClicks).toBe(3);
    expect(adminDryBody.summary.purgedTickets).toBe(1);

    // 3. Assert ZERO side effects in DB and Storage!
    const db = getDb();
    const [tAnonAfter] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, seeded.tAnon.id))
      .limit(1);
    expect(tAnonAfter?.requesterName).toBe("Andi Lama");
    expect(tAnonAfter?.contactAnonymizedAt).toBeNull();

    const [tPurgeAfter] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, seeded.tPurge.id))
      .limit(1);
    expect(tPurgeAfter).toBeTruthy();

    const [loanAfter] = await db
      .select()
      .from(loans)
      .where(eq(loans.id, seeded.loanPhoto.id))
      .limit(1);
    expect(loanAfter?.returnPhotoDeletedAt).toBeNull();
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, seeded.photoPath)).toBe(true);
    expect(testFetchMocks.storage.removeCalls).toHaveLength(0);

    const rawClicksAfter = await db
      .select()
      .from(linkClicks)
      .where(eq(linkClicks.linkId, seeded.link.id));
    expect(rawClicksAfter).toHaveLength(3);
    const dailyStatsAfter = await db
      .select()
      .from(linkDailyStats)
      .where(eq(linkDailyStats.linkId, seeded.link.id));
    expect(dailyStatsAfter).toHaveLength(0);

    // 4. Real execution (`dryRun: false`) actually mutates and matches dryRun preview counts
    const realRes = await adminRetentionRunPost(
      createNextRequest("http://localhost:3000/api/admin/retention/run", {
        method: "POST",
        body: { dryRun: false },
      }),
    );
    expect(realRes.status).toBe(200);
    const realBody = (await realRes.json()) as {
      ok: boolean;
      summary: {
        dryRun?: boolean;
        anonymizedTickets: number;
        deletedReturnPhotos: number;
        rolledUpClicks: number;
        purgedTickets: number;
      };
    };
    expect(realBody.summary.dryRun).toBe(false);
    expect(realBody.summary.anonymizedTickets).toBe(2);
    expect(realBody.summary.deletedReturnPhotos).toBe(1);
    expect(realBody.summary.rolledUpClicks).toBe(3);
    expect(realBody.summary.purgedTickets).toBe(1);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, seeded.photoPath)).toBe(false);
  });
});
