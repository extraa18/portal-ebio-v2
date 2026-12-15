import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getCronRetention } from "@/app/api/cron/retention/route";
import { POST as postShortenerCreate } from "@/app/api/shortener/create/route";
import { POST as postSurat } from "@/app/api/tickets/surat/route";
import * as rateLimit from "@/lib/rate-limit";
import * as ticketService from "@/modules/tickets/service";
import { proxy } from "@/proxy";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

describe("NEW-08 — Proxy DB fail-closed static 503 HTML & generic 503 config errors without env names", () => {
  const originalCronSecret = process.env.CRON_SECRET;
  const originalIpSalt = process.env.IP_HASH_SALT;

  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalCronSecret === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = originalCronSecret;

    if (originalIpSalt === undefined) delete process.env.IP_HASH_SALT;
    else process.env.IP_HASH_SALT = originalIpSalt;
  });

  it("fails closed to static generic HTML 503 when DB throws in proxy /lacak/*", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(rateLimit, "getRateLimitStatuses").mockRejectedValueOnce(
      new Error("DB connection refused postgresql://postgres:secret@db.internal:5432/postgres"),
    );

    const res1 = await proxy(
      createNextRequest("/lacak/SRT-0001-a1b2c3d4", { method: "GET", ip: "198.51.100.81" }),
    );
    expect(res1.status).toBe(503);
    expect(res1.headers.get("content-type")).toContain("text/html");
    expect(res1.headers.get("cache-control")).toContain("no-store");
    expect(res1.headers.get("referrer-policy")).toBe("no-referrer");
    expect(res1.headers.get("x-robots-tag")).toContain("noindex");
    const html1 = await res1.text();
    expect(html1).toContain("<!DOCTYPE html>");
    expect(html1).not.toContain("postgresql://");
    expect(html1).not.toContain("SRT-0001-a1b2c3d4");
    expect(html1).not.toContain("IP_HASH_SALT");
    expect(errSpy).toHaveBeenCalled();

    // Also fail closed if doesPublicTrackingTicketExist throws
    vi.spyOn(ticketService, "doesPublicTrackingTicketExist").mockRejectedValueOnce(
      new Error("DB timeout during ticket lookup"),
    );
    const res2 = await proxy(
      createNextRequest("/lacak/SRT-0002-deadbeef", { method: "GET", ip: "198.51.100.82" }),
    );
    expect(res2.status).toBe(503);
    expect(res2.headers.get("content-type")).toContain("text/html");
    const html2 = await res2.text();
    expect(html2).toBe(html1);
  });

  it("never exposes env var names (CRON_SECRET / IP_HASH_SALT) in HTTP 503 responses while logging server-side", async () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.CRON_SECRET = "";
    process.env.IP_HASH_SALT = "";

    const cronRes = await invokeRouteHandler(
      getCronRetention,
      createNextRequest("/api/cron/retention?dryRun=true", { method: "GET" }),
    );
    expect(cronRes.status).toBe(503);
    const cronText = await cronRes.text();
    expect(cronText).not.toMatch(/CRON_SECRET/i);

    const suratRes = await invokeRouteHandler(
      postSurat,
      createNextRequest("/api/tickets/surat", { method: "POST", body: {} }),
    );
    expect(suratRes.status).toBe(503);
    const suratText = await suratRes.text();
    expect(suratText).not.toMatch(/IP_HASH_SALT/i);

    const shortenerRes = await invokeRouteHandler(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", { method: "POST", body: {} }),
    );
    expect(shortenerRes.status).toBe(503);
    const shortenerText = await shortenerRes.text();
    expect(shortenerText).not.toMatch(/IP_HASH_SALT/i);

    const proxyRes = await proxy(
      createNextRequest("/lacak/SRT-0001-a1b2c3d4", { method: "GET", ip: "198.51.100.83" }),
    );
    expect(proxyRes.status).toBe(503);
    expect(proxyRes.headers.get("content-type")).toContain("text/html");
    const proxyText = await proxyRes.text();
    expect(proxyText).not.toMatch(/IP_HASH_SALT/i);

    // Server log must have recorded the configuration issue for operators
    const logged = errSpy.mock.calls.map((c) => c.join(" ")).join("\n");
    expect(logged).toContain("CRON_SECRET");
    expect(logged).toContain("IP_HASH_SALT");
  });
});
