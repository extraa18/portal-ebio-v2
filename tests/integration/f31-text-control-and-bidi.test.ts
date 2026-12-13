import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as postInventoryLoans } from "@/app/api/inventory/loans/route";
import { POST as postShortenerCreate } from "@/app/api/shortener/create/route";
import { POST as postSurat } from "@/app/api/tickets/surat/route";
import { getDb } from "@/db";
import { inventoryItems, links, tickets } from "@/db/schema";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

function getFutureDateIso(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return d.toISOString().slice(0, 10);
}

describe("F-31: reject NUL/control chars and strip Unicode BiDi overrides end-to-end", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("returns 400 (never 500 Postgres 22021) for NUL bytes on Surat, Inventory Loan, and Shortener", async () => {
    const db = getDb();
    const [item] = await db
      .insert(inventoryItems)
      .values({ name: "Tripod F31", category: "Dokumentasi", stockTotal: 2, active: true })
      .returning();

    const suratRes = await invokeRouteHandler(
      postSurat,
      createNextRequest("/api/tickets/surat", {
        method: "POST",
        ip: "198.51.100.71",
        body: {
          values: {
            departemen: "MEDFO",
            jenisSurat: "Undangan",
            namaKegiatan: "Acara\u0000NulByte",
            ditujukanUntuk: "Wadir",
            tanggalAcara: getFutureDateIso(10),
            tempat: "Aula",
            tanpaJamKhusus: true,
            deadlineSurat: getFutureDateIso(6),
            namaPj: "Rina",
            nrpPj: "2123600001",
            kontakPj: "081234567890",
            namaKetupel: "Dimas",
            nrpKetupel: "2123610001",
          },
        },
      }),
    );
    expect(suratRes.status).toBe(400);

    const loanRes = await invokeRouteHandler(
      postInventoryLoans,
      createNextRequest("/api/inventory/loans", {
        method: "POST",
        ip: "198.51.100.72",
        body: {
          department: "MEDFO",
          purpose: "Pinjam\u0000NulByte",
          borrowDate: getFutureDateIso(2),
          dueDate: getFutureDateIso(4),
          borrowerName: "Rina",
          borrowerContact: "081234567890",
          items: [{ itemId: item!.id, qty: 1 }],
        },
      }),
    );
    expect(loanRes.status).toBe(400);

    const shortRes = await invokeRouteHandler(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", {
        method: "POST",
        ip: "198.51.100.73",
        body: {
          targetUrl: "https://example.org/f31",
          title: "Judul\u0000Nul",
        },
      }),
    );
    expect(shortRes.status).toBe(400);
  });

  it("strips Unicode BiDi override characters before persisting tickets and shortlinks", async () => {
    const suratRes = await invokeRouteHandler<{
      ok: boolean;
      result?: { ticket: { code: string } };
    }>(
      postSurat,
      createNextRequest("/api/tickets/surat", {
        method: "POST",
        ip: "198.51.100.74",
        body: {
          values: {
            departemen: "MEDFO",
            jenisSurat: "Undangan",
            namaKegiatan: "Rapat \u202Egpj.exe\u202C Resmi",
            ditujukanUntuk: "Wadir \u200FPENS",
            tanggalAcara: getFutureDateIso(10),
            tempat: "Ruang 101",
            tanpaJamKhusus: true,
            deadlineSurat: getFutureDateIso(6),
            namaPj: "Rina \u202EKartika",
            nrpPj: "2123600001",
            kontakPj: "081234567890",
            namaKetupel: "Dimas",
            nrpKetupel: "2123610001",
          },
        },
      }),
    );
    expect(suratRes.status).toBe(201);
    const suratData = await suratRes.json();

    const db = getDb();
    const [savedTicket] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.code, suratData.result!.ticket.code));
    expect(savedTicket?.title).toBe("Rapat gpj.exe Resmi");
    expect(savedTicket?.requesterName).toBe("Rina Kartika");

    const shortRes = await invokeRouteHandler<{ ok: boolean; link?: { slug: string } }>(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", {
        method: "POST",
        ip: "198.51.100.75",
        body: {
          targetUrl: "https://example.org/f31-clean",
          customSlug: "bidi-f31",
          title: "Poster \u202Eterbalik\u202C",
        },
      }),
    );
    expect(shortRes.status).toBe(201);
    const [savedLink] = await db.select().from(links).where(eq(links.slug, "bidi-f31"));
    expect(savedLink?.title).toBe("Poster terbalik");
  });
});
