import { beforeEach, describe, expect, it } from "vitest";
import { POST as postAdminAdmins } from "@/app/api/admin/admins/route";
import { POST as postShortenerCreate } from "@/app/api/shortener/create/route";
import { getDb } from "@/db";
import { inventoryItems, loanItems, loans, tickets } from "@/db/schema";
import { createAdminAccount } from "@/modules/admin/service";
import { deleteInventoryItem } from "@/modules/inventory/service";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

describe("F-27: extract PostgreSQL error code from DrizzleQueryError.cause", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("returns friendly HTTP 409 (never 500) on duplicate custom shortener slug", async () => {
    const first = await invokeRouteHandler(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", {
        method: "POST",
        ip: "198.51.100.41",
        body: { targetUrl: "https://example.org/a", customSlug: "bentrok-f27" },
      }),
    );
    expect(first.status).toBe(201);

    const duplicate = await invokeRouteHandler(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", {
        method: "POST",
        ip: "198.51.100.42",
        body: { targetUrl: "https://example.org/b", customSlug: "bentrok-f27" },
      }),
    );
    expect(duplicate.status).toBe(409);
    const body = (await duplicate.json()) as { ok: boolean; field?: string; message: string };
    expect(body.ok).toBe(false);
    expect(body.field).toBe("customSlug");
    expect(body.message).toContain("bentrok-f27");
  });

  it("returns 201 for exactly one and 409 (never 500) for all losers during concurrent shortener slug race", async () => {
    const responses = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        invokeRouteHandler(
          postShortenerCreate,
          createNextRequest("/api/shortener/create", {
            method: "POST",
            ip: `198.51.100.${50 + idx}`,
            body: { targetUrl: `https://example.org/r${idx}`, customSlug: "race-slug-f27" },
          }),
        ),
      ),
    );

    const statuses = responses.map((r) => r.status).sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409, 409, 409, 409]);
  });

  it("returns friendly 409 (never 500/unhandled error) during concurrent duplicate createAdminAccount race", async () => {
    asAdmin();

    const outcomes = await Promise.all(
      Array.from({ length: 5 }, () =>
        createAdminAccount({
          email: "concurrent.f27@ebio.test",
          name: "Pengurus Paralel",
          role: "operator",
        }),
      ),
    );

    const okCount = outcomes.filter((o) => o.ok).length;
    const conflictCount = outcomes.filter((o) => !o.ok && o.status === 409).length;
    expect(okCount).toBe(1);
    expect(conflictCount).toBe(4);

    // Also verify via route handler POST /api/admin/admins
    const routeDup = await invokeRouteHandler(
      postAdminAdmins,
      createNextRequest("/api/admin/admins", {
        method: "POST",
        body: { email: "concurrent.f27@ebio.test", name: "Duplikat", role: "operator" },
      }),
    );
    expect(routeDup.status).toBe(409);
  });

  it("returns friendly 409 (never 500) when deleteInventoryItem encounters FK 23503 conflict", async () => {
    const db = getDb();
    const [item] = await db
      .insert(inventoryItems)
      .values({ name: "Mic Wireless F27", category: "Audio", stockTotal: 1, active: true })
      .returning();
    const [ticket] = await db
      .insert(tickets)
      .values({
        code: "INV-0001",
        publicToken: generatePublicTrackingToken(),
        service: "inventaris",
        status: "diproses",
        title: "Pinjam Mic F27",
        payload: {},
      })
      .returning();
    const [loan] = await db
      .insert(loans)
      .values({
        ticketId: ticket!.id,
        purpose: "Acara F27",
        borrowDate: "2026-12-20",
        dueDate: "2026-12-22",
        status: "borrowed",
      })
      .returning();
    await db.insert(loanItems).values({ loanId: loan!.id, itemId: item!.id, qty: 1 });

    const outcome = await deleteInventoryItem(item!.id);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.status).toBe(409);
    }
  });
});
