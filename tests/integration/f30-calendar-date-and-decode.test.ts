import { beforeEach, describe, expect, it } from "vitest";
import { GET as getAdminExportTickets } from "@/app/api/admin/export/tickets/route";
import { GET as getAdminTickets } from "@/app/api/admin/tickets/route";
import { GET as getInventoryCatalog } from "@/app/api/inventory/catalog/route";
import { POST as postInventoryLoans } from "@/app/api/inventory/loans/route";
import TrackTicketPage from "@/app/lacak/[kode]/page";
import { getDb } from "@/db";
import { inventoryItems } from "@/db/schema";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

describe("F-30: real calendar date validation & safe decodeURIComponent", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("rejects impossible calendar dates (2026-99-99, 2026-02-31) on POST /api/inventory/loans with 400", async () => {
    const db = getDb();
    const [item] = await db
      .insert(inventoryItems)
      .values({ name: "Proyektor F30", category: "Elektronik", stockTotal: 1, active: true })
      .returning();

    const res = await invokeRouteHandler(
      postInventoryLoans,
      createNextRequest("/api/inventory/loans", {
        method: "POST",
        ip: "198.51.100.60",
        body: {
          department: "MEDFO",
          purpose: "Uji Tanggal F30",
          borrowDate: "2026-99-99",
          dueDate: "2026-99-99",
          borrowerName: "Budi",
          borrowerContact: "081234567890",
          items: [{ itemId: item!.id, qty: 1 }],
        },
      }),
    );

    expect(res.status).toBe(400);
  });

  it("handles impossible calendar dates gracefully on catalog & admin ticket filter/export without 500", async () => {
    const db = getDb();
    await db
      .insert(inventoryItems)
      .values({ name: "Kamera F30", category: "Dokumentasi", stockTotal: 2, active: true });

    const catRes = await invokeRouteHandler(
      getInventoryCatalog,
      createNextRequest("/api/inventory/catalog", {
        method: "GET",
        searchParams: { borrowDate: "2026-99-99", dueDate: "2026-02-31" },
      }),
    );
    expect(catRes.status).toBe(200);

    asAdmin();
    const adminRes = await invokeRouteHandler(
      getAdminTickets,
      createNextRequest("/api/admin/tickets", {
        method: "GET",
        searchParams: { from: "2026-99-99", to: "2026-02-31" },
      }),
    );
    expect(adminRes.status).toBe(200);

    const exportRes = await invokeRouteHandler(
      getAdminExportTickets,
      createNextRequest("/api/admin/export/tickets", {
        method: "GET",
        searchParams: { from: "2026-99-99", to: "2026-02-31" },
      }),
    );
    expect(exportRes.status).toBe(200);
  });

  it("does NOT throw URIError on malformed percent-encoding in /lacak/[kode] (triggers clean 404 instead)", async () => {
    let caught: unknown;
    try {
      await TrackTicketPage({
        params: Promise.resolve({ kode: "%E0%A4%A" }),
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeDefined();
    expect(caught).not.toBeInstanceOf(URIError);
    expect((caught as { digest?: string }).digest).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
  });
});
