import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as getAdminAdmins, POST as postAdminAdmins } from "@/app/api/admin/admins/route";
import {
  DELETE as deleteAdminById,
  PATCH as patchAdminById,
} from "@/app/api/admin/admins/[id]/route";
import { GET as exportConfig } from "@/app/api/admin/export/config/route";
import { GET as exportLoans } from "@/app/api/admin/export/loans/route";
import { GET as exportTickets } from "@/app/api/admin/export/tickets/route";
import {
  GET as getInventoryItems,
  POST as postInventoryItems,
} from "@/app/api/admin/inventory/items/route";
import {
  DELETE as deleteInventoryItemById,
  PATCH as patchInventoryItemById,
} from "@/app/api/admin/inventory/items/[id]/route";
import { GET as getInventoryLoans } from "@/app/api/admin/inventory/loans/route";
import { GET as getLoanProof } from "@/app/api/admin/inventory/loans/[id]/proof/route";
import { PATCH as patchInventoryLoanById } from "@/app/api/admin/inventory/loans/[id]/route";
import {
  GET as getInventoryPolicy,
  PUT as putInventoryPolicy,
} from "@/app/api/admin/inventory/policy/route";
import { POST as postRetentionRun } from "@/app/api/admin/retention/run/route";
import { GET as getAdminSettings, PUT as putAdminSettings } from "@/app/api/admin/settings/route";
import { POST as postAdminShortener } from "@/app/api/admin/shortener/route";
import {
  DELETE as deleteAdminShortenerById,
  PATCH as patchAdminShortenerById,
} from "@/app/api/admin/shortener/[id]/route";
import { POST as postTelegramAction } from "@/app/api/admin/telegram/action/route";
import {
  GET as getTelegramRouting,
  PUT as putTelegramRouting,
} from "@/app/api/admin/telegram/routing/route";
import { GET as getAdminTickets } from "@/app/api/admin/tickets/route";
import {
  GET as getAdminTicketById,
  PATCH as patchAdminTicketById,
} from "@/app/api/admin/tickets/[id]/route";
import { POST as postRotateTicketToken } from "@/app/api/admin/tickets/[id]/rotate-token/route";
import { getDb } from "@/db";
import { admins, inventoryItems, links, loanItems, loans, tickets } from "@/db/schema";
import { getAllEditableSettings } from "@/modules/admin/service";
import { PROOFS_BUCKET } from "@/modules/inventory/storage";
import { saveTelegramRouting } from "@/modules/telegram/queue";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { asAdmin, asNonWhitelisted, asOperator, clearTestSession } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

const ADMIN_API_DIR = path.resolve(process.cwd(), "src/app/api/admin");

function walkRouteFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkRouteFiles(full));
    } else if (entry.name === "route.ts") {
      results.push(path.relative(ADMIN_API_DIR, full).replace(/\\/g, "/"));
    }
  }
  return results.sort();
}

const KNOWN_ADMIN_ROUTE_FILES = [
  "admins/[id]/route.ts",
  "admins/route.ts",
  "export/config/route.ts",
  "export/loans/route.ts",
  "export/tickets/route.ts",
  "inventory/items/[id]/route.ts",
  "inventory/items/route.ts",
  "inventory/loans/[id]/proof/route.ts",
  "inventory/loans/[id]/route.ts",
  "inventory/loans/route.ts",
  "inventory/policy/route.ts",
  "retention/run/route.ts",
  "settings/route.ts",
  "shortener/[id]/route.ts",
  "shortener/route.ts",
  "telegram/action/route.ts",
  "telegram/routing/route.ts",
  "tickets/[id]/rotate-token/route.ts",
  "tickets/[id]/route.ts",
  "tickets/route.ts",
] as const;

describe("F-02 — Admin API RBAC & Exhaustive Guard Scanner", () => {
  it("scans every file under src/app/api/admin and fails if any route or handler omits requireAdminApi()", () => {
    const discovered = walkRouteFiles(ADMIN_API_DIR);
    expect(discovered).toEqual([...KNOWN_ADMIN_ROUTE_FILES]);

    const missingGuards: string[] = [];

    for (const relPath of discovered) {
      const source = fs.readFileSync(path.join(ADMIN_API_DIR, relPath), "utf-8");
      const handlers = [
        ...source.matchAll(/export\s+async\s+function\s+(GET|POST|PUT|PATCH|DELETE)\b/g),
      ];
      expect(handlers.length).toBeGreaterThan(0);

      for (let i = 0; i < handlers.length; i++) {
        const match = handlers[i]!;
        const method = match[1]!;
        const startIdx = match.index ?? 0;
        const endIdx =
          i + 1 < handlers.length ? (handlers[i + 1]!.index ?? source.length) : source.length;
        const handlerSlice = source.slice(startIdx, endIdx);

        if (!handlerSlice.includes("requireAdminApi(")) {
          missingGuards.push(`${relPath}:${method}`);
        }
      }
    }

    expect(missingGuards).toEqual([]);
  });

  describe("runtime RBAC checks across every endpoint under src/app/api/admin", () => {
    let adminId: number;
    let extraAdminId: number;
    let ticketId: number;
    let itemId: number;
    let deletableItemId: number;
    let loanId: number;
    let linkId: number;

    beforeEach(async () => {
      const seeded = await resetAndSeedTestDb();
      adminId = seeded.admin.id;
      const db = getDb();

      const [extraAdmin] = await db
        .insert(admins)
        .values({
          email: "extra.operator@ebio.test",
          name: "Extra Operator",
          role: "operator",
          active: true,
        })
        .returning();
      extraAdminId = extraAdmin!.id;

      const [item] = await db
        .insert(inventoryItems)
        .values({ name: "Proyektor Uji", category: "Elektronik", stockTotal: 2, active: true })
        .returning();
      itemId = item!.id;

      const [unusedItem] = await db
        .insert(inventoryItems)
        .values({ name: "Kabel Cadangan", category: "Logistik", stockTotal: 1, active: true })
        .returning();
      deletableItemId = unusedItem!.id;

      const [ticket] = await db
        .insert(tickets)
        .values({
          code: "INV-0001",
          publicToken: generatePublicTrackingToken(),
          service: "inventaris",
          status: "diproses",
          title: "Peminjaman Uji RBAC",
          department: "MEDFO",
          payload: {},
          requesterName: "Budi Uji",
          requesterContact: "6281234567890",
        })
        .returning();
      ticketId = ticket!.id;

      const proofPath = "proofs/rbac-proof.jpg";
      testFetchMocks.storage.putFile(PROOFS_BUCKET, proofPath);

      const [loan] = await db
        .insert(loans)
        .values({
          ticketId,
          borrowerName: "Budi Uji",
          borrowerContact: "6281234567890",
          purpose: "Peminjaman Uji RBAC",
          borrowDate: "2027-01-10",
          dueDate: "2027-01-12",
          status: "borrowed",
          returnPhotoPath: proofPath,
        })
        .returning();
      loanId = loan!.id;

      await db.insert(loanItems).values({ loanId, itemId, qty: 1 });

      const [link] = await db
        .insert(links)
        .values({
          slug: "rbac-link",
          targetUrl: "https://pens.ac.id/berita",
          title: "Tautan Uji",
          active: true,
        })
        .returning();
      linkId = link!.id;

      await saveTelegramRouting(
        {
          surat: { chatId: "-100111222333", threadId: 5, enabled: true },
          desain: { chatId: "", threadId: null, enabled: false },
          konsul: { chatId: "", threadId: null, enabled: false },
          inventaris: { chatId: "", threadId: null, enabled: false },
        },
        adminId,
      );
    });

    it("enforces operator=403 and admin=200/201 on ALL super-admin-only endpoints (including F-02 endpoints)", async () => {
      const currentSettings = await getAllEditableSettings();
      const validRouting = {
        surat: { chatId: "-100111222333", threadId: 5, enabled: true },
        desain: { chatId: "", threadId: null, enabled: false },
        konsul: { chatId: "", threadId: null, enabled: false },
        inventaris: { chatId: "", threadId: null, enabled: false },
      };

      const superAdminCases: Array<{
        name: string;
        call: () => Promise<{ status: number }>;
        expectedAdminStatus: number[];
      }> = [
        {
          name: "GET /api/admin/admins (D11)",
          call: () =>
            invokeRouteHandler(
              getAdminAdmins,
              createNextRequest("/api/admin/admins", { method: "GET" }),
            ),
          expectedAdminStatus: [200],
        },
        {
          name: "GET /api/admin/settings (D11)",
          call: () =>
            invokeRouteHandler(
              getAdminSettings,
              createNextRequest("/api/admin/settings", { method: "GET" }),
            ),
          expectedAdminStatus: [200],
        },
        {
          name: "GET /api/admin/telegram/routing (D11)",
          call: () =>
            invokeRouteHandler(
              getTelegramRouting,
              createNextRequest("/api/admin/telegram/routing", { method: "GET" }),
            ),
          expectedAdminStatus: [200],
        },
        {
          name: "PUT /api/admin/telegram/routing (F-02)",
          call: () =>
            invokeRouteHandler(
              putTelegramRouting,
              createNextRequest("/api/admin/telegram/routing", {
                method: "PUT",
                body: validRouting,
              }),
            ),
          expectedAdminStatus: [200],
        },
        {
          name: "POST /api/admin/telegram/action check_status (F-02)",
          call: () =>
            invokeRouteHandler(
              postTelegramAction,
              createNextRequest("/api/admin/telegram/action", {
                method: "POST",
                body: { action: "check_status" },
              }),
            ),
          expectedAdminStatus: [200],
        },
        {
          name: "POST /api/admin/telegram/action register_webhook (F-02)",
          call: () =>
            invokeRouteHandler(
              postTelegramAction,
              createNextRequest("/api/admin/telegram/action", {
                method: "POST",
                body: { action: "register_webhook" },
              }),
            ),
          expectedAdminStatus: [200],
        },
        {
          name: "POST /api/admin/telegram/action send_test (F-02)",
          call: () =>
            invokeRouteHandler(
              postTelegramAction,
              createNextRequest("/api/admin/telegram/action", {
                method: "POST",
                body: { action: "send_test", service: "surat" },
              }),
            ),
          expectedAdminStatus: [200],
        },
        {
          name: "PUT /api/admin/inventory/policy (F-02)",
          call: () =>
            invokeRouteHandler(
              putInventoryPolicy,
              createNextRequest("/api/admin/inventory/policy", {
                method: "PUT",
                body: { requireApproval: true, maxLoanDays: 10 },
              }),
            ),
          expectedAdminStatus: [200],
        },
        {
          name: "PUT /api/admin/settings",
          call: () =>
            invokeRouteHandler(
              putAdminSettings,
              createNextRequest("/api/admin/settings", { method: "PUT", body: currentSettings }),
            ),
          expectedAdminStatus: [200],
        },
        {
          name: "POST /api/admin/retention/run",
          call: () =>
            invokeRouteHandler(
              postRetentionRun,
              createNextRequest("/api/admin/retention/run", { method: "POST" }),
            ),
          expectedAdminStatus: [200],
        },
        {
          name: "POST /api/admin/admins",
          call: () =>
            invokeRouteHandler(
              postAdminAdmins,
              createNextRequest("/api/admin/admins", {
                method: "POST",
                body: {
                  email: "new.staff@ebio.test",
                  name: "Staf Baru",
                  role: "operator",
                  telegramUserId: 9100001,
                },
              }),
            ),
          expectedAdminStatus: [201],
        },
        {
          name: "PATCH /api/admin/admins/[id]",
          call: () =>
            invokeRouteHandler(
              patchAdminById,
              createNextRequest(`/api/admin/admins/${extraAdminId}`, {
                method: "PATCH",
                body: { active: false, telegramUserId: 9100002 },
              }),
              { params: { id: String(extraAdminId) } },
            ),
          expectedAdminStatus: [200],
        },
        {
          name: "POST /api/admin/tickets/[id]/rotate-token (F-15)",
          call: () =>
            invokeRouteHandler(
              postRotateTicketToken,
              createNextRequest(`/api/admin/tickets/${ticketId}/rotate-token`, {
                method: "POST",
              }),
              { params: { id: String(ticketId) } },
            ),
          expectedAdminStatus: [200],
        },
        {
          name: "GET /api/admin/export/config (F-07)",
          call: () =>
            invokeRouteHandler(
              exportConfig,
              createNextRequest("/api/admin/export/config", { method: "GET" }),
            ),
          expectedAdminStatus: [200],
        },
        {
          name: "DELETE /api/admin/admins/[id]",
          call: () =>
            invokeRouteHandler(
              deleteAdminById,
              createNextRequest(`/api/admin/admins/${extraAdminId}`, { method: "DELETE" }),
              { params: { id: String(extraAdminId) } },
            ),
          expectedAdminStatus: [200],
        },
      ];

      for (const tc of superAdminCases) {
        clearTestSession();
        expect((await tc.call()).status, `${tc.name} unauthenticated`).toBe(401);

        asNonWhitelisted();
        expect((await tc.call()).status, `${tc.name} non-whitelisted`).toBe(403);

        asOperator();
        expect((await tc.call()).status, `${tc.name} operator must be 403`).toBe(403);

        asAdmin();
        const adminRes = await tc.call();
        expect(tc.expectedAdminStatus, `${tc.name} admin got ${adminRes.status}`).toContain(
          adminRes.status,
        );
      }
    });

    it("restricts POST /api/admin/telegram/action send_test strictly to saved chatId (blocks arbitrary chatId)", async () => {
      asAdmin();

      // Attacker/misconfigured request passing an arbitrary unsaved chatId MUST be rejected
      const arbitraryRes = await invokeRouteHandler<{ ok: boolean; message?: string }>(
        postTelegramAction,
        createNextRequest("/api/admin/telegram/action", {
          method: "POST",
          body: {
            action: "send_test",
            service: "surat",
            chatId: "-1009999999999",
            threadId: 99,
          },
        }),
      );
      expect(arbitraryRes.status).toBe(400);
      expect(await arbitraryRes.json()).toMatchObject({ ok: false });
      expect(testFetchMocks.telegram.calls.filter((c) => c.method === "sendMessage")).toHaveLength(
        0,
      );

      // Sending to saved service without arbitrary override succeeds & uses saved chatId/threadId
      const savedRes = await invokeRouteHandler(
        postTelegramAction,
        createNextRequest("/api/admin/telegram/action", {
          method: "POST",
          body: { action: "send_test", service: "surat" },
        }),
      );
      expect(savedRes.status).toBe(200);
      const sendCalls = testFetchMocks.telegram.calls.filter((c) => c.method === "sendMessage");
      expect(sendCalls).toHaveLength(1);
      expect(sendCalls[0]?.body.chat_id).toBe("-100111222333");
      expect(sendCalls[0]?.body.message_thread_id).toBe(5);
    });

    it("enforces unauthenticated=401, outsider=403, and allows both operator & admin on operational endpoints", async () => {
      const makeCreateItemReq = (name: string) => {
        const fd = new FormData();
        fd.set("name", name);
        fd.set("category", "Logistik");
        fd.set("stockTotal", "3");
        fd.set("condition", "baik");
        fd.set("active", "true");
        return createNextRequest("/api/admin/inventory/items", { method: "POST", formData: fd });
      };

      const operationalCases: Array<{
        name: string;
        call: (roleTag: string) => Promise<{ status: number }>;
      }> = [
        {
          name: "GET /api/admin/inventory/policy",
          call: () =>
            invokeRouteHandler(
              getInventoryPolicy,
              createNextRequest("/api/admin/inventory/policy", { method: "GET" }),
            ),
        },
        {
          name: "GET /api/admin/export/loans",
          call: () =>
            invokeRouteHandler(
              exportLoans,
              createNextRequest("/api/admin/export/loans", { method: "GET" }),
            ),
        },
        {
          name: "GET /api/admin/export/tickets",
          call: () =>
            invokeRouteHandler(
              exportTickets,
              createNextRequest("/api/admin/export/tickets", { method: "GET" }),
            ),
        },
        {
          name: "GET /api/admin/inventory/items",
          call: () =>
            invokeRouteHandler(
              getInventoryItems,
              createNextRequest("/api/admin/inventory/items", { method: "GET" }),
            ),
        },
        {
          name: "POST /api/admin/inventory/items",
          call: (tag) => invokeRouteHandler(postInventoryItems, makeCreateItemReq(`Tripod ${tag}`)),
        },
        {
          name: "PATCH /api/admin/inventory/items/[id]",
          call: () =>
            invokeRouteHandler(
              patchInventoryItemById,
              createNextRequest(`/api/admin/inventory/items/${itemId}`, {
                method: "PATCH",
                body: { active: true },
              }),
              { params: { id: String(itemId) } },
            ),
        },
        {
          name: "GET /api/admin/inventory/loans",
          call: () =>
            invokeRouteHandler(
              getInventoryLoans,
              createNextRequest("/api/admin/inventory/loans", { method: "GET" }),
            ),
        },
        {
          name: "GET /api/admin/inventory/loans/[id]/proof",
          call: () =>
            invokeRouteHandler(
              getLoanProof,
              createNextRequest(`/api/admin/inventory/loans/${loanId}/proof`, { method: "GET" }),
              { params: { id: String(loanId) } },
            ),
        },
        {
          name: "POST /api/admin/shortener",
          call: (tag) =>
            invokeRouteHandler(
              postAdminShortener,
              createNextRequest("/api/admin/shortener", {
                method: "POST",
                body: { targetUrl: "https://pens.ac.id/info", customSlug: `uji-${tag}` },
              }),
            ),
        },
        {
          name: "PATCH /api/admin/shortener/[id]",
          call: () =>
            invokeRouteHandler(
              patchAdminShortenerById,
              createNextRequest(`/api/admin/shortener/${linkId}`, {
                method: "PATCH",
                body: { active: true },
              }),
              { params: { id: String(linkId) } },
            ),
        },
        {
          name: "GET /api/admin/tickets",
          call: () =>
            invokeRouteHandler(
              getAdminTickets,
              createNextRequest("/api/admin/tickets", { method: "GET" }),
            ),
        },
        {
          name: "GET /api/admin/tickets/[id]",
          call: () =>
            invokeRouteHandler(
              getAdminTicketById,
              createNextRequest(`/api/admin/tickets/${ticketId}`, { method: "GET" }),
              { params: { id: String(ticketId) } },
            ),
        },
        {
          name: "PATCH /api/admin/tickets/[id]",
          call: () =>
            invokeRouteHandler(
              patchAdminTicketById,
              createNextRequest(`/api/admin/tickets/${ticketId}`, {
                method: "PATCH",
                body: { note: "Catatan uji", isPublicNote: false },
              }),
              { params: { id: String(ticketId) } },
            ),
        },
      ];

      for (const tc of operationalCases) {
        clearTestSession();
        expect((await tc.call("unauth")).status, `${tc.name} unauthenticated`).toBe(401);

        asNonWhitelisted();
        expect((await tc.call("outsider")).status, `${tc.name} outsider`).toBe(403);

        asOperator();
        const opRes = await tc.call("op");
        expect([200, 201], `${tc.name} operator got ${opRes.status}`).toContain(opRes.status);

        asAdmin();
        const admRes = await tc.call("adm");
        expect([200, 201], `${tc.name} admin got ${admRes.status}`).toContain(admRes.status);
      }

      // Single-use mutating operational routes: PATCH loan, DELETE shortener, DELETE inventory item
      clearTestSession();
      expect(
        (
          await invokeRouteHandler(
            patchInventoryLoanById,
            createNextRequest(`/api/admin/inventory/loans/${loanId}`, {
              method: "PATCH",
              body: { action: "mark_returned" },
            }),
            { params: { id: String(loanId) } },
          )
        ).status,
      ).toBe(401);
      asOperator();
      expect(
        (
          await invokeRouteHandler(
            patchInventoryLoanById,
            createNextRequest(`/api/admin/inventory/loans/${loanId}`, {
              method: "PATCH",
              body: { action: "mark_returned" },
            }),
            { params: { id: String(loanId) } },
          )
        ).status,
      ).toBe(200);

      clearTestSession();
      expect(
        (
          await invokeRouteHandler(
            deleteAdminShortenerById,
            createNextRequest(`/api/admin/shortener/${linkId}`, { method: "DELETE" }),
            { params: { id: String(linkId) } },
          )
        ).status,
      ).toBe(401);
      asOperator();
      expect(
        (
          await invokeRouteHandler(
            deleteAdminShortenerById,
            createNextRequest(`/api/admin/shortener/${linkId}`, { method: "DELETE" }),
            { params: { id: String(linkId) } },
          )
        ).status,
      ).toBe(200);

      clearTestSession();
      expect(
        (
          await invokeRouteHandler(
            deleteInventoryItemById,
            createNextRequest(`/api/admin/inventory/items/${deletableItemId}`, {
              method: "DELETE",
            }),
            { params: { id: String(deletableItemId) } },
          )
        ).status,
      ).toBe(401);
      asAdmin();
      expect(
        (
          await invokeRouteHandler(
            deleteInventoryItemById,
            createNextRequest(`/api/admin/inventory/items/${deletableItemId}`, {
              method: "DELETE",
            }),
            { params: { id: String(deletableItemId) } },
          )
        ).status,
      ).toBe(200);
    });
  });
});
