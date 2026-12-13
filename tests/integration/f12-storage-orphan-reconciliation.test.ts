import { beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { inventoryItems, loans, tickets } from "@/db/schema";
import { runDataRetentionCleanup } from "@/modules/admin/retention";
import { CATALOG_BUCKET, PROOFS_BUCKET } from "@/modules/inventory/storage";
import { resetAndSeedTestDb } from "../helpers/db";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

describe("F-12 — Pre-Purge Storage Photo Cleanup & Orphan Storage Reconciliation", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    testFetchMocks.resetAll();
  });

  it("deletes return_photo_path from Storage BEFORE purging an expired ticket even when returned_at is within photo retention window", async () => {
    const db = getDb();

    // Expired terminal ticket (completed 800d ago) whose loan has a proof photo with recent returned_at (10d ago)
    // so Step 2 (90d photo cutoff) does NOT touch it — Step 4 MUST still delete the Storage photo BEFORE purging the ticket!
    const [expiredTicket] = await db
      .insert(tickets)
      .values({
        code: "INV-1201",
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

    testFetchMocks.storage.putFile(CATALOG_BUCKET, validCatalogPath);
    testFetchMocks.storage.putFile(CATALOG_BUCKET, orphanCatalogPath);
    testFetchMocks.storage.putFile(PROOFS_BUCKET, validProofPath);
    testFetchMocks.storage.putFile(PROOFS_BUCKET, orphanProofPath);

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
});
