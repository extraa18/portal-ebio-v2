import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PATCH as patchItemById } from "@/app/api/admin/inventory/items/[id]/route";
import { getDb } from "@/db";
import { inventoryItems, loans, tickets } from "@/db/schema";
import { setSettingValue } from "@/lib/settings";
import { DEFAULT_RETENTION_POLICY, reconcileOrphanStorageObjects } from "@/modules/admin/retention";
import * as inventoryService from "@/modules/inventory/service";
import { CATALOG_BUCKET, PROOFS_BUCKET } from "@/modules/inventory/storage";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

const HOURS_48_AGO = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

async function makeValidJpegFile(name = "catalog.jpg"): Promise<File> {
  const buf = await sharp({
    create: { width: 16, height: 16, channels: 3, background: { r: 20, g: 80, b: 140 } },
  })
    .jpeg({ quality: 80 })
    .toBuffer();
  return new File([new Uint8Array(buf)], name, { type: "image/jpeg" });
}

describe("NEW-12 — PATCH items/[id] pre-upload validation/cleanup & Storage reconciliation pagination/reporting", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    testFetchMocks.resetAll();
    await setSettingValue({
      key: "retention_policy",
      value: { ...DEFAULT_RETENTION_POLICY, dryRunOnly: false },
    });
  });

  it("validates fields and checks item existence BEFORE uploading photo on PATCH /api/admin/inventory/items/[id], and cleans up uploaded photo on DB failure", async () => {
    const db = getDb();
    const [item] = await db
      .insert(inventoryItems)
      .values({
        name: "Proyektor Uji",
        category: "Elektronik",
        stockTotal: 2,
        condition: "baik",
        active: true,
      })
      .returning();

    asAdmin();

    // 1. Invalid field (stockTotal = -5) with valid photo -> 400 and ZERO Storage uploads
    const invalidFd = new FormData();
    invalidFd.set("stockTotal", "-5");
    invalidFd.set("photo", await makeValidJpegFile("invalid-field.jpg"));
    const resInvalid = await invokeRouteHandler(
      patchItemById,
      createNextRequest(`/api/admin/inventory/items/${item!.id}`, {
        method: "PATCH",
        formData: invalidFd,
      }),
      { params: { id: String(item!.id) } },
    );
    expect(resInvalid.status).toBe(400);
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(0);
    expect(testFetchMocks.storage.listFiles(CATALOG_BUCKET)).toHaveLength(0);

    // 2. Non-existent item ID with valid photo -> 404 and ZERO Storage uploads
    const missingFd = new FormData();
    missingFd.set("name", "Barang Hantu");
    missingFd.set("photo", await makeValidJpegFile("missing-item.jpg"));
    const resMissing = await invokeRouteHandler(
      patchItemById,
      createNextRequest("/api/admin/inventory/items/999999", {
        method: "PATCH",
        formData: missingFd,
      }),
      { params: { id: "999999" } },
    );
    expect(resMissing.status).toBe(404);
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(0);
    expect(testFetchMocks.storage.listFiles(CATALOG_BUCKET)).toHaveLength(0);

    // 3. DB update fails AFTER upload -> uploaded photo MUST be rolled back/deleted from Storage (0 orphans!)
    const spy = vi
      .spyOn(inventoryService, "updateInventoryItem")
      .mockRejectedValueOnce(new Error("Simulated DB update error"));
    try {
      const failDbFd = new FormData();
      failDbFd.set("name", "Proyektor Gagal DB");
      failDbFd.set("photo", await makeValidJpegFile("rollback-test.jpg"));
      const resFailDb = await invokeRouteHandler(
        patchItemById,
        createNextRequest(`/api/admin/inventory/items/${item!.id}`, {
          method: "PATCH",
          formData: failDbFd,
        }),
        { params: { id: String(item!.id) } },
      );
      expect(resFailDb.status).toBe(500);
      expect(testFetchMocks.storage.uploadCalls).toHaveLength(1);
      expect(testFetchMocks.storage.listFiles(CATALOG_BUCKET)).toHaveLength(0);
    } finally {
      spy.mockRestore();
    }
  });

  it("paginates Storage list() with offset past 500 objects and detects orphans beyond object #500", async () => {
    const db = getDb();
    const [t] = await db
      .insert(tickets)
      .values({
        code: "INV-1290",
        publicToken: generatePublicTrackingToken(),
        service: "inventaris",
        status: "selesai",
        title: "Uji Paginasi 510 Objek",
        requesterName: "Budi",
        requesterContact: "6281234561290",
        payload: { purpose: "Paginasi" },
      })
      .returning();

    // Put 505 valid referenced files (`proofs/a-001.jpg`..`proofs/a-505.jpg`)
    const validPaths: string[] = [];
    for (let i = 1; i <= 505; i++) {
      const p = `proofs/a-${String(i).padStart(4, "0")}.jpg`;
      validPaths.push(p);
      testFetchMocks.storage.putFile(PROOFS_BUCKET, p, undefined, undefined, HOURS_48_AGO);
    }

    // Put 1 old orphan at alphabetical position #506 (beyond first 500-item page!)
    const orphanBeyond500 = "proofs/z-orphan-beyond-500.jpg";
    testFetchMocks.storage.putFile(
      PROOFS_BUCKET,
      orphanBeyond500,
      undefined,
      undefined,
      HOURS_48_AGO,
    );

    // Seed 1 loan row so DB isn't empty; pass all 505 valid paths via fetchProofReferences
    await db.insert(loans).values({
      ticketId: t!.id,
      borrowerName: "Budi",
      borrowerContact: "6281234561290",
      purpose: "Paginasi",
      borrowDate: "2026-12-01",
      dueDate: "2026-12-02",
      status: "returned",
      returnPhotoPath: validPaths[0],
    });

    const result = await reconcileOrphanStorageObjects({
      dryRun: false,
      fetchProofReferences: async () => validPaths,
    });

    expect(result.reconciledOrphanPhotos).toBe(1);
    expect(result.orphanStorageObjects).toEqual([`${PROOFS_BUCKET}/${orphanBeyond500}`]);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, orphanBeyond500)).toBe(false);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, validPaths[0]!)).toBe(true);
  });

  it("reports clearly without deleting when DB references are empty while bucket still contains objects", async () => {
    const oldProof = "proofs/lonely-orphan-empty-db.jpg";
    testFetchMocks.storage.putFile(PROOFS_BUCKET, oldProof, undefined, undefined, HOURS_48_AGO);

    const result = await reconcileOrphanStorageObjects({ dryRun: false });
    expect(result.reconciledOrphanPhotos).toBe(0);
    expect(testFetchMocks.storage.removeCalls).toHaveLength(0);
    expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, oldProof)).toBe(true);
    expect(result.reconciliationNotices.length).toBeGreaterThanOrEqual(1);
    expect(result.reconciliationNotices[0]).toContain(PROOFS_BUCKET);
    expect(result.reconciliationNotices[0]).toMatch(/referensi.*kosong/i);
  });
});
