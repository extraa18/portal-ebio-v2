import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getAdminAdmins } from "@/app/api/admin/admins/route";
import { GET as getAdminSettings } from "@/app/api/admin/settings/route";
import { GET as getTelegramRouting } from "@/app/api/admin/telegram/routing/route";
import { getDb } from "@/db";
import { getPgErrorCode } from "@/db/errors";
import { telegramNotifications, tickets } from "@/db/schema";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { asAdmin, asOperator, TEST_ADMIN, TEST_OPERATOR } from "../helpers/auth";
import { resetAndSeedTestDb, withPostgresRole } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

// Capture Next.js redirect() invocations inside Server Component tests
const redirectMock = vi.fn((url: string) => {
  const err = new Error(`NEXT_REDIRECT:${url}`);
  (err as { digest?: string }).digest = `NEXT_REDIRECT;replace;${url};307;`;
  throw err;
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
}));

async function applyCurrentRlsSql(): Promise<void> {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is missing");
  const rlsSql = fs.readFileSync(path.resolve(process.cwd(), "src/db/rls.sql"), "utf8");
  const client = postgres(connectionString, { max: 1, prepare: false });
  try {
    await client.unsafe(rlsSql);
  } finally {
    await client.end();
  }
}

describe("D11 — Super-Admin-Only Pengaturan/Telegram (UI & GET API) + Tightened RLS", () => {
  beforeEach(async () => {
    redirectMock.mockClear();
    await resetAndSeedTestDb();
    await applyCurrentRlsSql();
  });

  it("blocks operator with 403 on GET /api/admin/{admins,settings,telegram/routing} while allowing full admin (200)", async () => {
    const endpoints = [
      { name: "GET /api/admin/admins", handler: getAdminAdmins, url: "/api/admin/admins" },
      { name: "GET /api/admin/settings", handler: getAdminSettings, url: "/api/admin/settings" },
      {
        name: "GET /api/admin/telegram/routing",
        handler: getTelegramRouting,
        url: "/api/admin/telegram/routing",
      },
    ];

    for (const ep of endpoints) {
      asOperator();
      const opRes = await invokeRouteHandler(
        ep.handler,
        createNextRequest(ep.url, { method: "GET" }),
      );
      expect(opRes.status, `${ep.name} must deny operator with 403`).toBe(403);

      asAdmin();
      const adminRes = await invokeRouteHandler(
        ep.handler,
        createNextRequest(ep.url, { method: "GET" }),
      );
      expect(adminRes.status, `${ep.name} must allow super-admin with 200`).toBe(200);
    }
  });

  it("redirects operator away from /admin/pengaturan and /admin/telegram pages while allowing super-admin", async () => {
    const { default: AdminSettingsPage } =
      await import("@/app/(admin-panel)/admin/pengaturan/page");
    const { default: AdminTelegramPage } = await import("@/app/(admin-panel)/admin/telegram/page");

    asOperator();
    await expect(AdminSettingsPage()).rejects.toThrow(/NEXT_REDIRECT:\/akses-ditolak/);
    await expect(AdminTelegramPage()).rejects.toThrow(/NEXT_REDIRECT:\/akses-ditolak/);

    redirectMock.mockClear();
    asAdmin();
    await expect(AdminSettingsPage()).resolves.toBeTruthy();
    await expect(AdminTelegramPage()).resolves.toBeTruthy();
    expect(redirectMock).not.toHaveBeenCalled();
  });

  it("enforces tightened Postgres RLS: revokes authenticated writes on public.tickets & storage.objects (inventory-proofs) and restricts admins/settings/telegram_notifications SELECT to super-admin", async () => {
    const db = getDb();

    // Seed 1 ticket, 1 telegram notification, and 1 storage.objects proof entry
    const [ticket] = await db
      .insert(tickets)
      .values({
        code: "SRT-1101",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "baru",
        title: "Tiket Uji RLS D11",
        requesterName: "Budi",
        requesterContact: "6281234561101",
        payload: {},
      })
      .returning();

    await db.insert(telegramNotifications).values({
      ticketId: ticket!.id,
      notificationType: "new_ticket",
      chatId: "-100999000111",
      payloadHtml: "<b>Uji D11</b>",
      status: "pending",
    });

    await db.execute(sql`
      GRANT SELECT, INSERT, UPDATE, DELETE ON storage.objects TO authenticated;
      INSERT INTO storage.objects (bucket_id, name)
      VALUES ('inventory-proofs', 'proofs/d11-protected-proof.jpg')
    `);

    // 1. Neither operator NOR super-admin may UPDATE or DELETE public.tickets via authenticated role (42501)
    for (const [label, userId] of [
      ["operator", TEST_OPERATOR.userId],
      ["admin", TEST_ADMIN.userId],
    ] as const) {
      let updateErrCode: string | null = null;
      try {
        await withPostgresRole("authenticated", userId, async (tx) => {
          await tx`UPDATE public.tickets SET retain_permanently = true WHERE id = ${ticket!.id}`;
        });
      } catch (err) {
        updateErrCode = getPgErrorCode(err);
      }
      expect(updateErrCode, `${label} UPDATE public.tickets must fail with 42501`).toBe("42501");

      let deleteErrCode: string | null = null;
      try {
        await withPostgresRole("authenticated", userId, async (tx) => {
          await tx`DELETE FROM public.tickets WHERE id = ${ticket!.id}`;
        });
      } catch (err) {
        deleteErrCode = getPgErrorCode(err);
      }
      expect(deleteErrCode, `${label} DELETE public.tickets must fail with 42501`).toBe("42501");

      // 2. Neither operator NOR super-admin may DELETE storage.objects in inventory-proofs
      await withPostgresRole("authenticated", userId, async (tx) => {
        await tx`DELETE FROM storage.objects WHERE bucket_id = 'inventory-proofs' AND name = 'proofs/d11-protected-proof.jpg'`;
      });
    }

    // Proof object must still exist in storage.objects
    const remainingObjects = await db.execute(sql`
      SELECT name FROM storage.objects
      WHERE bucket_id = 'inventory-proofs' AND name = 'proofs/d11-protected-proof.jpg'
    `);
    expect(remainingObjects.length).toBe(1);

    // 3. Operator sees 0 rows on admins, settings, telegram_notifications
    const opCounts = await withPostgresRole("authenticated", TEST_OPERATOR.userId, async (tx) => {
      const a = await tx`SELECT id FROM public.admins`;
      const s = await tx`SELECT key FROM public.settings`;
      const n = await tx`SELECT id FROM public.telegram_notifications`;
      return { admins: a.length, settings: s.length, notifications: n.length };
    });
    expect(opCounts).toEqual({ admins: 0, settings: 0, notifications: 0 });

    // 4. Super-admin can still SELECT admins, settings, telegram_notifications
    const adminCounts = await withPostgresRole("authenticated", TEST_ADMIN.userId, async (tx) => {
      const a = await tx`SELECT id FROM public.admins`;
      const s = await tx`SELECT key FROM public.settings`;
      const n = await tx`SELECT id FROM public.telegram_notifications`;
      return { admins: a.length, settings: s.length, notifications: n.length };
    });
    expect(adminCounts.admins).toBeGreaterThanOrEqual(2);
    expect(adminCounts.settings).toBeGreaterThanOrEqual(1);
    expect(adminCounts.notifications).toBeGreaterThanOrEqual(1);
  });
});
