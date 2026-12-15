import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as getAdminAdmins, POST as postAdminAdmins } from "@/app/api/admin/admins/route";
import { GET as getAdminSettings, PUT as putAdminSettings } from "@/app/api/admin/settings/route";
import { POST as postSuratTicket } from "@/app/api/tickets/surat/route";
import { getDb } from "@/db";
import { inventoryItems, telegramNotifications, tickets } from "@/db/schema";
import {
  createReturnProofSignedUrl,
  PROOFS_BUCKET,
  uploadReturnProofPhoto,
} from "@/modules/inventory/storage";
import { saveTelegramRouting } from "@/modules/telegram/queue";
import { asAdmin, asNonWhitelisted, asOperator, clearTestSession } from "../helpers/auth";
import { resetAndSeedTestDb, withPostgresRole } from "../helpers/db";
import { createNextRequest, flushAfterCallbacks, invokeRouteHandler } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

describe("Integration Harness Patterns (Tahap R1 / F-26)", () => {
  let seededAdminId: number;

  beforeEach(async () => {
    const seeded = await resetAndSeedTestDb();
    seededAdminId = seeded.admin.id;
  });

  it("1. menolak akses endpoint admin tanpa login dengan HTTP 401", async () => {
    clearTestSession();

    const settingsRes = await invokeRouteHandler(
      getAdminSettings,
      createNextRequest("/api/admin/settings", { method: "GET" }),
    );
    expect(settingsRes.status).toBe(401);
    expect(await settingsRes.json()).toMatchObject({ ok: false });

    const adminsRes = await invokeRouteHandler(
      getAdminAdmins,
      createNextRequest("/api/admin/admins", { method: "GET" }),
    );
    expect(adminsRes.status).toBe(401);
    expect(await adminsRes.json()).toMatchObject({ ok: false });
  });

  it("2. menolak peran operator (dan akun non-whitelist) ke endpoint super-admin dengan HTTP 403, tetapi mengizinkan admin", async () => {
    const payload = {
      email: "pengurus.baru@ebio.test",
      name: "Pengurus Baru",
      role: "operator",
    };

    // Operator -> 403 on super-admin endpoint
    asOperator();
    const operatorRes = await invokeRouteHandler(
      postAdminAdmins,
      createNextRequest("/api/admin/admins", { method: "POST", body: payload }),
    );
    expect(operatorRes.status).toBe(403);
    expect(await operatorRes.json()).toMatchObject({ ok: false });

    const operatorPutSettings = await invokeRouteHandler(
      putAdminSettings,
      createNextRequest("/api/admin/settings", { method: "PUT", body: {} }),
    );
    expect(operatorPutSettings.status).toBe(403);

    // Authenticated Google account not in whitelist -> 403
    asNonWhitelisted();
    const outsiderRes = await invokeRouteHandler(
      postAdminAdmins,
      createNextRequest("/api/admin/admins", { method: "POST", body: payload }),
    );
    expect(outsiderRes.status).toBe(403);

    // Super-admin -> 201
    asAdmin();
    const adminRes = await invokeRouteHandler<{ ok: boolean; admin?: { email: string } }>(
      postAdminAdmins,
      createNextRequest("/api/admin/admins", { method: "POST", body: payload }),
    );
    expect(adminRes.status).toBe(201);
    const body = await adminRes.json();
    expect(body.ok).toBe(true);
    expect(body.admin?.email).toBe("pengurus.baru@ebio.test");
  });

  it("3. membuat 20 tiket Surat paralel lewat Route Handler dengan kode unik berurutan dan outbox Telegram mock", async () => {
    await saveTelegramRouting(
      {
        surat: { chatId: "-100999888777", threadId: 4, enabled: true },
        desain: { chatId: "", threadId: null, enabled: false },
        konsul: { chatId: "", threadId: null, enabled: false },
        inventaris: { chatId: "", threadId: null, enabled: false },
      },
      seededAdminId,
    );

    const futureDate = "2027-06-20";
    const deadlineDate = "2027-06-18";

    const requests = Array.from({ length: 20 }, (_, index) =>
      invokeRouteHandler<{ ok: boolean; result?: { ticket: { code: string } } }>(
        postSuratTicket,
        createNextRequest("/api/tickets/surat", {
          method: "POST",
          ip: `198.51.100.${index + 1}`,
          body: {
            values: {
              departemen: "MEDFO",
              jenisSurat: "Undangan",
              namaKegiatan: `Seminar Paralel Uji #${index + 1}`,
              ditujukanUntuk: "Wakil Direktur Kemahasiswaan PENS",
              tanggalAcara: futureDate,
              tempat: "Auditorium Pascasarjana",
              tanpaJamKhusus: false,
              jamMulai: "08:00",
              jamSelesai: "11:00",
              deadlineSurat: deadlineDate,
              namaPj: `PJ Uji ${index + 1}`,
              nrpPj: `212360${String(index + 1).padStart(4, "0")}`,
              kontakPj: `08123456${String(1000 + index)}`,
              namaKetupel: `Ketupel Uji ${index + 1}`,
              nrpKetupel: `212361${String(index + 1).padStart(4, "0")}`,
            },
          },
        }),
      ),
    );

    const results = await Promise.all(requests);
    await flushAfterCallbacks();

    const codes: string[] = [];
    for (const res of results) {
      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.ok).toBe(true);
      if (data.result?.ticket.code) {
        codes.push(data.result.ticket.code);
      }
    }

    const uniqueCodes = new Set(codes);
    expect(codes).toHaveLength(20);
    expect(uniqueCodes.size).toBe(20);
    expect([...uniqueCodes].sort()).toEqual(
      Array.from({ length: 20 }, (_, i) => `SRT-${String(i + 1).padStart(4, "0")}`),
    );

    const db = getDb();
    const rows = await db.select({ code: tickets.code }).from(tickets);
    expect(rows).toHaveLength(20);

    // Per-group Telegram pacing (F-16) caps sends at 18/min/group and defers the remaining 2 safely
    const sendCalls = testFetchMocks.telegram.calls.filter((c) => c.method === "sendMessage");
    expect(sendCalls).toHaveLength(18);
    const deferredRows = await db
      .select({ status: telegramNotifications.status, attempts: telegramNotifications.attempts })
      .from(telegramNotifications)
      .where(eq(telegramNotifications.status, "pending"));
    expect(deferredRows).toHaveLength(2);
    expect(deferredRows.every((r) => r.attempts === 0)).toBe(true);
  });

  it("4. memverifikasi RLS dari src/db/rls.sql aktif di DB ephemeral dan Mock Supabase Storage berjalan", async () => {
    const db = getDb();

    // All 13 public tables have RLS enabled
    const rlsStatus = await db.execute<{ tablename: string; rowsecurity: boolean }>(sql`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public'
      ORDER BY tablename
    `);
    expect(rlsStatus.length).toBe(13);
    expect(rlsStatus.every((r) => r.rowsecurity === true)).toBe(true);

    // Seed 1 active + 1 inactive catalog item and verify `anon` RLS isolation
    await db.insert(inventoryItems).values([
      { name: "Proyektor Aktif", category: "Elektronik", stockTotal: 2, active: true },
      { name: "Kamera Nonaktif", category: "Dokumentasi", stockTotal: 1, active: false },
    ]);

    const anonCatalog = await withPostgresRole("anon", null, async (tx) => {
      return tx<{ name: string }[]>`SELECT name FROM public.inventory_items ORDER BY id`;
    });
    expect(anonCatalog.map((r) => r.name)).toEqual(["Proyektor Aktif"]);

    await expect(
      withPostgresRole("anon", null, async (tx) => {
        return tx`SELECT id FROM public.tickets`;
      }),
    ).rejects.toThrow(/permission denied/i);

    // Verify Supabase Storage mock handles upload + signed URL through real createSupabaseAdminClient()
    const validJpeg = new File(
      [
        new Uint8Array([
          0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00,
          0x01, 0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06,
          0x05, 0x08, 0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b,
          0x0c, 0x19, 0x12, 0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20,
          0x24, 0x2e, 0x27, 0x20, 0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30, 0x31,
          0x34, 0x34, 0x34, 0x1f, 0x27, 0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff,
          0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00,
          0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
          0x00, 0x00, 0x00, 0x08, 0xff, 0xc4, 0x00, 0x14, 0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00,
          0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0xff, 0xda, 0x00, 0x08,
          0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0x00, 0xff, 0xd9,
        ]),
      ],
      "bukti.jpg",
      { type: "image/jpeg" },
    );
    const uploaded = await uploadReturnProofPhoto(42, validJpeg);
    expect(uploaded.ok).toBe(true);
    if (uploaded.ok) {
      expect(testFetchMocks.storage.hasFile(PROOFS_BUCKET, uploaded.path)).toBe(true);
      const signed = await createReturnProofSignedUrl(uploaded.path, 900);
      expect(signed).toContain("mock-signed-token");
    }
  });
});
