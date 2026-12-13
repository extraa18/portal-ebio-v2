import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { GET as getCronOverdue } from "@/app/api/cron/inventory-overdue/route";
import { GET as getCronRetention } from "@/app/api/cron/retention/route";
import { GET as getCronTelegramRetry } from "@/app/api/cron/telegram-retry/route";
import { hashIp } from "@/lib/ip";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

describe("F-22 — Strict Rejection of Empty/Placeholder CRON_SECRET & IP_HASH_SALT (No Static Fallback)", () => {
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
        /IP_HASH_SALT/i,
      );
    }

    // Valid high-entropy salt succeeds
    process.env.IP_HASH_SALT = "a9f8e7d6c5b4a39281706f5e4d3c2b1a";
    const digest = hashIp("203.0.113.42");
    expect(digest).toHaveLength(64);
  });

  it("rejects ALL cron endpoints (401) when CRON_SECRET is missing, short, or still a placeholder — even if Bearer header matches the placeholder", async () => {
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
        const res = await invokeRouteHandler(
          cron.handler,
          createNextRequest(cron.path, {
            method: "GET",
            headers: badSecret ? { authorization: `Bearer ${badSecret}` } : {},
          }),
        );
        expect(
          res.status,
          `${cron.name} must reject invalid CRON_SECRET="${badSecret}" with 401`,
        ).toBe(401);
      }
    }

    // Valid non-placeholder CRON_SECRET is accepted
    const validSecret = "9c8b7a6f5e4d3c2b1a09887766554433";
    process.env.CRON_SECRET = validSecret;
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
