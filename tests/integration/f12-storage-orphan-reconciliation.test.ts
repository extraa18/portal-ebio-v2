import { beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { inventoryItems, loans, tickets } from "@/db/schema";
import { setSettingValue } from "@/lib/settings";
import {
  DEFAULT_RETENTION_POLICY,
  reconcileOrphanStorageObjects,
  runDataRetentionCleanup,
} from "@/modules/admin/retention";
import { CATALOG_BUCKET, PROOFS_BUCKET } from "@/modules/inventory/storage";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { resetAndSeedTestDb } from "../helpers/db";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

const HOURS_48_AGO = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
const HOURS_2_AGO = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();

describe("F-12 — Pre-Purge Storage Photo Cleanup & Orphan Storage Reconciliation", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    testFetchMocks.resetAll();
    await setSettingValue({
      key: "retention_policy",
      value: { ...DEFAULT_RETENTION_POLICY, dryRunOnly: false },
    });
  });

  it("deletes return_photo_path from Storage BEFORE purging an expired ticket even when returned_at is within photo retention window", async () => {
    const db = getDb();

    // Expired terminal ticket (completed 800d ago) whose loan has a proof photo with recent returned_at (10d ago)
    // so Step 2 (90d photo cutoff) does NOT touch it — Step 4 MUST still delete the Storage photo BEFORE purging the ticket!
    const [expiredTicket] = await db
      .insert(tickets)
      .values({
        code: "INV-1201",
        publicToken: generatePublicTrackingToken(),
        service: "inventaris",
        status: "selesai",
        title: "Tiket Kedaluwarsa Masih Punya Foto",
        requesterName: "Budi Foto",
        requesterContact: "6281234561201",
        payload: { purpose: "Uji F-12" },
        retainPermanently: false,
        createdAt: sql`now() - interval '810 days'`,
        completedAt: sql`now() - interval '800 days'`,
      })
      .returning();

    const prePurgePhoto = "proofs/f12-pre-purge-proof.jpg";
    testFetchMocks.storage.putFile(PROOFS_BUCKET, prePurgePhoto);

    await db.insert(loans).values({
      ticketId: expiredTicket!.id,
      borrowerName: "Budi Foto",
      borrowerContact: "6281234561201",
      purpose: "Uji F-12",
      borrowDate: "2024-01-01",
      dueDate: "2024-01-05",
      status: "returned",
      returnedAt: sql`now() - interval '10 days'`,
      returnPhotoPath: prePurgePhoto,
    });

    // Dry-run must NOT delete the photo or ticket
    const dry = await runDataRetentionCleanup({ dryRun: true });
    expect(dry.purgedTickets).toBe(1);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, prePurgePhoto)).toBe(true);

    // Real execution MUST remove the Storage photo BEFORE purging the ticket (0 orphan left!)
    const actual = await runDataRetentionCleanup({ dryRun: false });
    expect(actual.purgedTickets).toBe(1);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, prePurgePhoto)).toBe(false);
    expect((await db.select().from(tickets).where(eq(tickets.id, expiredTicket!.id))).length).toBe(
      0,
    );
  });

  it("reconciles orphan Storage objects (no matching DB row): reports only in dryRun, deletes on execution, while preserving referenced files", async () => {
    const db = getDb();

    // Seed 1 referenced catalog photo + 1 referenced proof photo (MUST be preserved!)
    const validCatalogPath = "items/f12-valid-item.jpg";
    const validProofPath = "proofs/f12-valid-proof.jpg";
    const orphanCatalogPath = "items/f12-orphan-item.jpg";
    const orphanProofPath = "proofs/f12-orphan-proof.jpg";

    testFetchMocks.storage.putFile(
      CATALOG_BUCKET,
      validCatalogPath,
      undefined,
      undefined,
      HOURS_48_AGO,
    );
    testFetchMocks.storage.putFile(
      CATALOG_BUCKET,
      orphanCatalogPath,
      undefined,
      undefined,
      HOURS_48_AGO,
    );
    testFetchMocks.storage.putFile(
      PROOFS_BUCKET,
      validProofPath,
      undefined,
      undefined,
      HOURS_48_AGO,
    );
    testFetchMocks.storage.putFile(
      PROOFS_BUCKET,
      orphanProofPath,
      undefined,
      undefined,
      HOURS_48_AGO,
    );

    await db.insert(inventoryItems).values({
      name: "Barang Dengan Foto Valid",
      category: "Elektronik",
      stockTotal: 1,
      condition: "baik",
      active: true,
      photoPath: validCatalogPath,
    });

    const [activeTicket] = await db
      .insert(tickets)
      .values({
        code: "INV-1202",
        publicToken: generatePublicTrackingToken(),
        service: "inventaris",
        status: "selesai",
        title: "Pinjam Foto Valid",
        requesterName: "Rina",
        requesterContact: "6281234561202",
        payload: { purpose: "Valid" },
        completedAt: sql`now() - interval '5 days'`,
      })
      .returning();

    await db.insert(loans).values({
      ticketId: activeTicket!.id,
      borrowerName: "Rina",
      borrowerContact: "6281234561202",
      purpose: "Valid",
      borrowDate: "2026-12-01",
      dueDate: "2026-12-05",
      status: "returned",
      returnedAt: sql`now() - interval '5 days'`,
      returnPhotoPath: validProofPath,
    });

    // 1. Dry-run MUST report 2 orphan Storage objects WITHOUT removing anything
    const dry = (await runDataRetentionCleanup({ dryRun: true })) as {
      reconciledOrphanPhotos?: number;
      orphanStorageObjects?: string[];
    };
    expect(dry.reconciledOrphanPhotos).toBe(2);
    expect(dry.orphanStorageObjects).toEqual(
      expect.arrayContaining([
        `${PROOFS_BUCKET}/${orphanProofPath}`,
        `${CATALOG_BUCKET}/${orphanCatalogPath}`,
      ]),
    );
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, orphanProofPath)).toBe(true);
    expect(testFetchMocks.storage.hasFile(CATALOG_BUCKET, orphanCatalogPath)).toBe(true);
    expect(testFetchMocks.storage.removeCalls).toHaveLength(0);

    // 2. Execution MUST delete both orphans while keeping BOTH referenced files untouched
    const actual = (await runDataRetentionCleanup({ dryRun: false })) as {
      reconciledOrphanPhotos?: number;
    };
    expect(actual.reconciledOrphanPhotos).toBe(2);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, orphanProofPath)).toBe(false);
    expect(testFetchMocks.storage.hasFile(CATALOG_BUCKET, orphanCatalogPath)).toBe(false);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, validProofPath)).toBe(true);
    expect(testFetchMocks.storage.hasFile(CATALOG_BUCKET, validCatalogPath)).toBe(true);

    // 3. Second consecutive execution is idempotent (0 orphans left)
    const secondRun = (await runDataRetentionCleanup({ dryRun: false })) as {
      reconciledOrphanPhotos?: number;
    };
    expect(secondRun.reconciledOrphanPhotos).toBe(0);
  });

  it("safeguard (a): skips unreferenced objects newer than 24 hours and only deletes orphans > 24h old", async () => {
    const db = getDb();
    const validProof = "proofs/f12-age-valid.jpg";
    const freshOrphan = "proofs/f12-age-fresh-2h.jpg";
    const staleOrphan = "proofs/f12-age-stale-48h.jpg";

    testFetchMocks.storage.putFile(PROOFS_BUCKET, validProof, undefined, undefined, HOURS_48_AGO);
    testFetchMocks.storage.putFile(PROOFS_BUCKET, freshOrphan, undefined, undefined, HOURS_2_AGO);
    testFetchMocks.storage.putFile(PROOFS_BUCKET, staleOrphan, undefined, undefined, HOURS_48_AGO);

    const [t] = await db
      .insert(tickets)
      .values({
        code: "INV-1210",
        publicToken: generatePublicTrackingToken(),
        service: "inventaris",
        status: "selesai",
        title: "Pinjam Safeguard Age",
        requesterName: "Andi",
        requesterContact: "6281234561210",
        payload: { purpose: "Safeguard Age" },
        completedAt: sql`now() - interval '2 days'`,
      })
      .returning();

    await db.insert(loans).values({
      ticketId: t!.id,
      borrowerName: "Andi",
      borrowerContact: "6281234561210",
      purpose: "Safeguard Age",
      borrowDate: "2026-12-01",
      dueDate: "2026-12-05",
      status: "returned",
      returnedAt: sql`now() - interval '2 days'`,
      returnPhotoPath: validProof,
    });

    const result = await reconcileOrphanStorageObjects({ dryRun: false });
    expect(result.reconciledOrphanPhotos).toBe(1);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, staleOrphan)).toBe(false);
    // Fresh (< 24h) unreferenced upload MUST be preserved (protects in-flight uploads!)
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, freshOrphan)).toBe(true);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, validProof)).toBe(true);
  });

  it("safeguard (b): aborts reconciliation when DB reference set is empty or DB query fails while bucket contains objects", async () => {
    const oldProof1 = "proofs/f12-empty-db-1.jpg";
    const oldProof2 = "proofs/f12-empty-db-2.jpg";
    testFetchMocks.storage.putFile(PROOFS_BUCKET, oldProof1, undefined, undefined, HOURS_48_AGO);
    testFetchMocks.storage.putFile(PROOFS_BUCKET, oldProof2, undefined, undefined, HOURS_48_AGO);

    // 1. DB `loans` has 0 return_photo_path rows while bucket has 2 objects -> MUST ABORT (0 deletions!)
    const emptyResult = await reconcileOrphanStorageObjects({ dryRun: false });
    expect(emptyResult.reconciledOrphanPhotos).toBe(0);
    expect(testFetchMocks.storage.removeCalls).toHaveLength(0);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, oldProof1)).toBe(true);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, oldProof2)).toBe(true);

    // 2. DB reference query fails/throws -> MUST ABORT (0 deletions!)
    const failedDbResult = await reconcileOrphanStorageObjects({
      dryRun: false,
      fetchProofReferences: async () => {
        throw new Error("Simulated DB connection timeout");
      },
    } as Parameters<typeof reconcileOrphanStorageObjects>[0]);
    expect(failedDbResult.reconciledOrphanPhotos).toBe(0);
    expect(testFetchMocks.storage.removeCalls).toHaveLength(0);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, oldProof1)).toBe(true);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, oldProof2)).toBe(true);
  });

  it("safeguard (c): caps orphan deletions at 100 objects per execution and processes the remainder on the next run", async () => {
    const db = getDb();
    const validProof = "proofs/f12-cap-valid.jpg";
    testFetchMocks.storage.putFile(PROOFS_BUCKET, validProof, undefined, undefined, HOURS_48_AGO);

    const [t] = await db
      .insert(tickets)
      .values({
        code: "INV-1211",
        publicToken: generatePublicTrackingToken(),
        service: "inventaris",
        status: "selesai",
        title: "Pinjam Safeguard Cap 100",
        requesterName: "Siti",
        requesterContact: "6281234561211",
        payload: { purpose: "Safeguard Cap" },
        completedAt: sql`now() - interval '2 days'`,
      })
      .returning();

    await db.insert(loans).values({
      ticketId: t!.id,
      borrowerName: "Siti",
      borrowerContact: "6281234561211",
      purpose: "Safeguard Cap",
      borrowDate: "2026-12-01",
      dueDate: "2026-12-05",
      status: "returned",
      returnedAt: sql`now() - interval '2 days'`,
      returnPhotoPath: validProof,
    });

    // Place 125 >24h orphan files in Storage
    for (let i = 1; i <= 125; i++) {
      testFetchMocks.storage.putFile(
        PROOFS_BUCKET,
        `proofs/f12-cap-orphan-${String(i).padStart(3, "0")}.jpg`,
        undefined,
        undefined,
        HOURS_48_AGO,
      );
    }

    // Dry-run reports at most 100 for this execution and touches nothing
    const dry = await reconcileOrphanStorageObjects({ dryRun: true });
    expect(dry.reconciledOrphanPhotos).toBe(100);
    expect(testFetchMocks.storage.removeCalls).toHaveLength(0);

    // Run 1 deletes EXACTLY 100 orphans -> 25 orphans + 1 valid file = 26 files remain
    const run1 = await reconcileOrphanStorageObjects({ dryRun: false });
    expect(run1.reconciledOrphanPhotos).toBe(100);
    expect(testFetchMocks.storage.listFiles(PROOFS_BUCKET)).toHaveLength(26);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, validProof)).toBe(true);

    // Run 2 deletes the remaining 25 orphans -> strictly 1 valid file remains
    const run2 = await reconcileOrphanStorageObjects({ dryRun: false });
    expect(run2.reconciledOrphanPhotos).toBe(25);
    expect(testFetchMocks.storage.listFiles(PROOFS_BUCKET)).toEqual([validProof]);
  });
});
