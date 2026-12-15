import { beforeEach, describe, expect, it } from "vitest";
import { GET as getLoanProof } from "@/app/api/admin/inventory/loans/[id]/proof/route";
import { getDb } from "@/db";
import { loans, tickets } from "@/db/schema";
import { PROOFS_BUCKET } from "@/modules/inventory/storage";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

describe("NEW-13 — GET /api/admin/inventory/loans/[id]/proof Cache-Control: no-store", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    testFetchMocks.resetAll();
  });

  it("sets Cache-Control: no-store on signed proof URL responses", async () => {
    const db = getDb();
    const proofPath = "proofs/new13-test-proof.jpg";
    testFetchMocks.storage.putFile(PROOFS_BUCKET, proofPath);

    const [t] = await db
      .insert(tickets)
      .values({
        code: "INV-1301",
        publicToken: generatePublicTrackingToken(),
        service: "inventaris",
        status: "selesai",
        title: "Uji Header Proof",
        requesterName: "Budi",
        requesterContact: "6281234561301",
        payload: { purpose: "Uji Header" },
      })
      .returning();

    const [loan] = await db
      .insert(loans)
      .values({
        ticketId: t!.id,
        borrowerName: "Budi",
        borrowerContact: "6281234561301",
        purpose: "Uji Header",
        borrowDate: "2026-12-01",
        dueDate: "2026-12-02",
        status: "returned",
        returnPhotoPath: proofPath,
      })
      .returning();

    asAdmin();
    const res = await invokeRouteHandler(
      getLoanProof,
      createNextRequest(`/api/admin/inventory/loans/${loan!.id}/proof`, { method: "GET" }),
      { params: { id: String(loan!.id) } },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");
  });
});
