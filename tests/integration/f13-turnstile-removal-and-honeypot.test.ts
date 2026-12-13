import { readFileSync } from "node:fs";
import path from "node:path";
import { count } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { POST as postShortenerCreate } from "@/app/api/shortener/create/route";
import { POST as postSurat } from "@/app/api/tickets/surat/route";
import { getDb } from "@/db";
import { links, tickets } from "@/db/schema";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

function getFutureDateIso(daysAhead: number): string {
  const d = new Date(Date.now() + daysAhead * 86_400_000);
  return d.toISOString().slice(0, 10);
}

describe("F-13 (D1): remove Turnstile hook/env and enforce shortener honeypot", () => {
  const originalTurnstileSecret = process.env.TURNSTILE_SECRET_KEY;

  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  afterEach(() => {
    if (originalTurnstileSecret === undefined) {
      delete process.env.TURNSTILE_SECRET_KEY;
    } else {
      process.env.TURNSTILE_SECRET_KEY = originalTurnstileSecret;
    }
  });

  it("does NOT block SOP ticket submission even if TURNSTILE_SECRET_KEY is set in environment", async () => {
    process.env.TURNSTILE_SECRET_KEY = "legacy-secret-should-be-ignored";

    const res = await invokeRouteHandler(
      postSurat,
      createNextRequest("/api/tickets/surat", {
        method: "POST",
        ip: "198.51.100.13",
        body: {
          _hp: "",
          values: {
            departemen: "MEDFO",
            jenisSurat: "Undangan",
            namaKegiatan: "Rapat Koordinasi F-13",
            ditujukanUntuk: "Wakil Direktur Kemahasiswaan PENS",
            tanggalAcara: getFutureDateIso(10),
            tempat: "Ruang Rapat PENS",
            tanpaJamKhusus: false,
            jamMulai: "09:00",
            jamSelesai: "11:00",
            deadlineSurat: getFutureDateIso(6),
            namaPj: "Budi Santoso",
            nrpPj: "2123600001",
            kontakPj: "081234567890",
            namaKetupel: "Siti Aminah",
            nrpKetupel: "2123610001",
          },
        },
      }),
    );

    expect(res.status).toBe(201);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(true);

    const db = getDb();
    const [ticketRow] = await db.select({ total: count() }).from(tickets);
    expect(ticketRow?.total).toBe(1);
  });

  it("rejects POST /api/shortener/create when honeypot (_hp) is filled without creating a link", async () => {
    const res = await invokeRouteHandler(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", {
        method: "POST",
        ip: "198.51.100.14",
        body: {
          targetUrl: "https://example.org/pendaftaran-ebio",
          customSlug: "bot-spam-link",
          _hp: "i-am-a-bot",
        },
      }),
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as { ok: boolean };
    expect(body.ok).toBe(false);

    const db = getDb();
    const [linkRow] = await db.select({ total: count() }).from(links);
    expect(linkRow?.total).toBe(0);
  });

  it("removes Turnstile env keys and verification hook from source files and .env.example", () => {
    const root = process.cwd();
    const checkedFiles = [
      "src/lib/env.ts",
      "src/modules/tickets/service.ts",
      "src/modules/tickets/submit-handler.ts",
      ".env.example",
    ];

    for (const relPath of checkedFiles) {
      const content = readFileSync(path.join(root, relPath), "utf8");
      expect(content, `${relPath} must not reference TURNSTILE_SECRET_KEY`).not.toContain(
        "TURNSTILE_SECRET_KEY",
      );
      expect(content, `${relPath} must not reference NEXT_PUBLIC_TURNSTILE_SITE_KEY`).not.toContain(
        "NEXT_PUBLIC_TURNSTILE_SITE_KEY",
      );
      expect(content, `${relPath} must not contain verifyTurnstileIfConfigured`).not.toContain(
        "verifyTurnstileIfConfigured",
      );
    }
  });
});
