import { count } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { POST as postLoans } from "@/app/api/inventory/loans/route";
import { POST as postReturns } from "@/app/api/inventory/returns/route";
import { POST as postShortenerCreate } from "@/app/api/shortener/create/route";
import { POST as postSurat } from "@/app/api/tickets/surat/route";
import { getDb } from "@/db";
import { links, loans, tickets } from "@/db/schema";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

function getFutureDateIso(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return d.toISOString().slice(0, 10);
}

describe("NEW-11 — Honeypot _hp rejects every non-empty / non-undefined value across all types", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  const nonAllowedHpValues: Array<{ label: string; value: unknown }> = [
    { label: "non-empty string", value: "spam" },
    { label: "whitespace string", value: "   " },
    { label: "positive number", value: 12345 },
    { label: "zero number", value: 0 },
    { label: "boolean true", value: true },
    { label: "boolean false", value: false },
    { label: "null", value: null },
    { label: "non-empty array", value: ["spam"] },
    { label: "empty array", value: [] },
    { label: "plain object", value: { bot: true } },
  ];

  it("rejects all non-empty/non-undefined _hp types on POST /api/shortener/create", async () => {
    for (let i = 0; i < nonAllowedHpValues.length; i++) {
      const sample = nonAllowedHpValues[i]!;
      const res = await invokeRouteHandler(
        postShortenerCreate,
        createNextRequest("/api/shortener/create", {
          method: "POST",
          ip: `198.51.111.${10 + i}`,
          body: {
            targetUrl: "https://example.org/valid-target",
            customSlug: `hp-check-${i}`,
            _hp: sample.value,
          },
        }),
      );
      expect(res.status, `shortener must reject _hp (${sample.label}) with 400`).toBe(400);
    }

    const db = getDb();
    const [linkRow] = await db.select({ total: count() }).from(links);
    expect(linkRow?.total).toBe(0);
  });

  it("rejects non-string _hp values on POST /api/tickets/surat and POST /api/inventory/loans", async () => {
    const validSuratValues = {
      departemen: "MEDFO",
      jenisSurat: "Undangan",
      namaKegiatan: "Kegiatan Uji Honeypot",
      ditujukanUntuk: "Wadir Kemahasiswaan",
      tanggalAcara: getFutureDateIso(10),
      tempat: "Ruang Rapat",
      tanpaJamKhusus: true,
      jamMulai: "",
      jamSelesai: "",
      deadlineSurat: getFutureDateIso(5),
      namaPj: "Budi",
      nrpPj: "2123600001",
      kontakPj: "081234567890",
      namaKetupel: "Siti",
      nrpKetupel: "2123610001",
    };

    for (const badHp of [12345, ["spam"], false, null, "   "]) {
      const suratRes = await invokeRouteHandler(
        postSurat,
        createNextRequest("/api/tickets/surat", {
          method: "POST",
          ip: "198.51.112.10",
          body: { _hp: badHp, values: validSuratValues },
        }),
      );
      expect(suratRes.status, `surat must reject _hp=${JSON.stringify(badHp)}`).toBe(400);

      const loanRes = await invokeRouteHandler(
        postLoans,
        createNextRequest("/api/inventory/loans", {
          method: "POST",
          ip: "198.51.112.11",
          body: {
            _hp: badHp,
            department: "MEDFO",
            purpose: "Uji Honeypot",
            borrowDate: getFutureDateIso(2),
            dueDate: getFutureDateIso(3),
            borrowerName: "Budi",
            borrowerContact: "081234567890",
            items: [{ itemId: 1, qty: 1 }],
          },
        }),
      );
      expect(loanRes.status, `loans must reject _hp=${JSON.stringify(badHp)}`).toBe(400);
    }

    const db = getDb();
    const [ticketRow] = await db.select({ total: count() }).from(tickets);
    const [loanRow] = await db.select({ total: count() }).from(loans);
    expect(ticketRow?.total).toBe(0);
    expect(loanRow?.total).toBe(0);
  });

  it("rejects whitespace or File _hp in FormData on POST /api/inventory/returns", async () => {
    const fdWhitespace = new FormData();
    fdWhitespace.set("_hp", "   ");
    fdWhitespace.set("ticketCode", "INV-0001");
    fdWhitespace.set("phoneLast4", "7890");
    const res1 = await invokeRouteHandler(
      postReturns,
      createNextRequest("/api/inventory/returns", {
        method: "POST",
        ip: "198.51.112.20",
        formData: fdWhitespace,
      }),
    );
    expect(res1.status).toBe(400);
    const body1 = (await res1.json()) as { message: string };
    expect(body1.message).toContain("Permintaan tidak dapat diproses");

    const fdFile = new FormData();
    fdFile.set("_hp", new File(["bot"], "bot.txt", { type: "text/plain" }));
    fdFile.set("ticketCode", "INV-0001");
    fdFile.set("phoneLast4", "7890");
    const res2 = await invokeRouteHandler(
      postReturns,
      createNextRequest("/api/inventory/returns", {
        method: "POST",
        ip: "198.51.112.21",
        formData: fdFile,
      }),
    );
    expect(res2.status).toBe(400);
    const body2 = (await res2.json()) as { message: string };
    expect(body2.message).toContain("Permintaan tidak dapat diproses");
  });
});
