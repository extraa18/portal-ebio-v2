import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as getAdminTickets } from "@/app/api/admin/tickets/route";
import { GET as getCronOverdue } from "@/app/api/cron/inventory-overdue/route";
import { GET as getCronRetention } from "@/app/api/cron/retention/route";
import { GET as getCronTelegramRetry } from "@/app/api/cron/telegram-retry/route";
import { GET as getHealth } from "@/app/api/health/route";
import { POST as postInventoryLoan } from "@/app/api/inventory/loans/route";
import { POST as postInventoryReturn } from "@/app/api/inventory/returns/route";
import { GET as getShortenerCheck } from "@/app/api/shortener/check/route";
import { POST as postShortenerCreate } from "@/app/api/shortener/create/route";
import { POST as postSurat } from "@/app/api/tickets/surat/route";
import { hashIp } from "@/lib/ip";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

describe("F-22 — Strict Rejection of Empty/Placeholder CRON_SECRET & IP_HASH_SALT with Clear 503 & Live /api/health", () => {
  const originalCronSecret = process.env.CRON_SECRET;
  const originalIpSalt = process.env.IP_HASH_SALT;

  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  afterEach(() => {
    if (originalCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalCronSecret;

    if (originalIpSalt === undefined) delete process.env.IP_HASH_SALT;
    else process.env.IP_HASH_SALT = originalIpSalt;
  });

  it("throws from hashIp() instead of falling back to a static salt whenever IP_HASH_SALT is missing, short, or placeholder", () => {
    const invalidSalts: Array<string | undefined> = [
      undefined,
      "",
      "   ",
      "too-short",
      "dev-fallback-salt",
      "replace-with-at-least-32-random-characters",
      "your-secret-salt-value-here",
      "changeme-1234567890123456",
      "placeholder-salt-value-1234",
      "<replace-me-with-random-salt>",
    ];

    for (const badSalt of invalidSalts) {
      if (badSalt === undefined) delete process.env.IP_HASH_SALT;
      else process.env.IP_HASH_SALT = badSalt;

      expect(() => hashIp("203.0.113.42"), `salt=${String(badSalt)} must throw`).toThrow(
        /konfigurasi keamanan server/i,
      );
    }

    process.env.IP_HASH_SALT = "a9f8e7d6c5b4a39281706f5e4d3c2b1a";
    expect(hashIp("203.0.113.42")).toHaveLength(64);
  });

  it("returns clear 503 config errors ONLY on endpoints needing IP_HASH_SALT while keeping /api/health and admin endpoints alive (200)", async () => {
    process.env.IP_HASH_SALT = "";
    process.env.CRON_SECRET = "";

    // 1. /api/health MUST remain alive (200 healthy) even when BOTH secrets are empty
    const healthRes = await invokeRouteHandler<{ ok: boolean; database: string }>(
      getHealth,
      createNextRequest("/api/health", { method: "GET" }),
    );
    expect(healthRes.status).toBe(200);
    expect(await healthRes.json()).toMatchObject({ ok: true, database: "connected" });

    // 2. Admin routes that do not require IP_HASH_SALT remain alive (200)
    asAdmin();
    const adminRes = await invokeRouteHandler<{ ok: boolean }>(
      getAdminTickets,
      createNextRequest("/api/admin/tickets", { method: "GET" }),
    );
    expect(adminRes.status).toBe(200);

    // 3. Endpoints requiring IP_HASH_SALT MUST return clear 503 (never mysterious 500)
    const saltDependentCalls = [
      {
        name: "POST /api/tickets/surat",
        run: () =>
          invokeRouteHandler<{ ok: boolean; code?: string; message?: string }>(
            postSurat,
            createNextRequest("/api/tickets/surat", { method: "POST", body: {} }),
          ),
      },
      {
        name: "POST /api/inventory/loans",
        run: () =>
          invokeRouteHandler<{ ok: boolean; code?: string; message?: string }>(
            postInventoryLoan,
            createNextRequest("/api/inventory/loans", { method: "POST", body: {} }),
          ),
      },
      {
        name: "POST /api/inventory/returns",
        run: () =>
          invokeRouteHandler<{ ok: boolean; code?: string; message?: string }>(
            postInventoryReturn,
            createNextRequest("/api/inventory/returns", {
              method: "POST",
              formData: new FormData(),
            }),
          ),
      },
      {
        name: "POST /api/shortener/create",
        run: () =>
          invokeRouteHandler<{ ok: boolean; code?: string; message?: string }>(
            postShortenerCreate,
            createNextRequest("/api/shortener/create", { method: "POST", body: {} }),
          ),
      },
      {
        name: "GET /api/shortener/check",
        run: () =>
          invokeRouteHandler<{ available?: boolean; code?: string; message?: string }>(
            getShortenerCheck,
            createNextRequest("/api/shortener/check?slug=uji-tes", { method: "GET" }),
          ),
      },
    ];

    for (const ep of saltDependentCalls) {
      const res = await ep.run();
      expect(res.status, `${ep.name} should return 503, not mysterious 500`).toBe(503);
      const body = await res.json();
      expect(body.code, `${ep.name} code`).toBe("SERVER_CONFIG_ERROR");
      expect(body.message, `${ep.name} generic message`).toMatch(/konfigurasi keamanan server/i);
      expect(body.message, `${ep.name} must not leak env name`).not.toMatch(/IP_HASH_SALT/i);
    }
  });

  it("returns clear 503 when CRON_SECRET is missing/placeholder (never executes), 401 on wrong token, and 200 on valid secret", async () => {
    const invalidSecrets = [
      "",
      "short-secret",
      "replace-with-random-cron-secret",
      "your-cron-secret-value-here",
      "change-me-1234567890123456",
      "placeholder_cron_secret_1234",
      "<CRON_SECRET_HERE>",
    ];

    const cronHandlers = [
      { name: "retention", path: "/api/cron/retention?dryRun=true", handler: getCronRetention },
      { name: "inventory-overdue", path: "/api/cron/inventory-overdue", handler: getCronOverdue },
      { name: "telegram-retry", path: "/api/cron/telegram-retry", handler: getCronTelegramRetry },
    ];

    for (const badSecret of invalidSecrets) {
      process.env.CRON_SECRET = badSecret;

      for (const cron of cronHandlers) {
        const res = await invokeRouteHandler<{ ok: boolean; code?: string; message?: string }>(
          cron.handler,
          createNextRequest(cron.path, {
            method: "GET",
            headers: badSecret ? { authorization: `Bearer ${badSecret}` } : {},
          }),
        );
        expect(
          res.status,
          `${cron.name} must return 503 when CRON_SECRET="${badSecret}" is invalid/placeholder`,
        ).toBe(503);
        const body = await res.json();
        expect(body.ok).toBe(false);
        expect(body.code).toBe("SERVER_CONFIG_ERROR");
        expect(body.message).toMatch(/konfigurasi server/i);
        expect(body.message).not.toMatch(/CRON_SECRET/i);
      }
    }

    // Valid CRON_SECRET set: wrong Bearer -> 401, valid Bearer -> 200
    const validSecret = "9c8b7a6f5e4d3c2b1a09887766554433";
    process.env.CRON_SECRET = validSecret;

    const wrongRes = await invokeRouteHandler(
      getCronRetention,
      createNextRequest("/api/cron/retention?dryRun=true", {
        method: "GET",
        headers: { authorization: "Bearer wrong-token-value-123456" },
      }),
    );
    expect(wrongRes.status).toBe(401);

    const okRes = await invokeRouteHandler(
      getCronRetention,
      createNextRequest("/api/cron/retention?dryRun=true", {
        method: "GET",
        headers: { authorization: `Bearer ${validSecret}` },
      }),
    );
    expect(okRes.status).toBe(200);
  });
});
