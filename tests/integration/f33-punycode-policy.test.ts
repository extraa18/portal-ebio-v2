import { beforeEach, describe, expect, it } from "vitest";
import { POST as postShortenerCreate } from "@/app/api/shortener/create/route";
import { setSettingValue } from "@/lib/settings";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

describe("F-33: shortener rejects punycode/IDN homographs unless explicitly allowed in settings", () => {
  let adminId: number;

  beforeEach(async () => {
    const seeded = await resetAndSeedTestDb();
    adminId = seeded.admin.id;
  });

  it("rejects Cyrillic IDN homograph and raw xn-- punycode by default via POST /api/shortener/create", async () => {
    const res1 = await invokeRouteHandler(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", {
        method: "POST",
        ip: "198.51.100.33",
        body: { targetUrl: "https://\u0435bio.my.id/test" },
      }),
    );
    expect(res1.status).toBe(400);

    const res2 = await invokeRouteHandler(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", {
        method: "POST",
        ip: "198.51.100.34",
        body: { targetUrl: "https://xn--pple-43d.com/login" },
      }),
    );
    expect(res2.status).toBe(400);
  });

  it("allows a punycode domain only after admin explicitly whitelists it in settings.allowed_punycode_domains", async () => {
    await setSettingValue({
      key: "allowed_punycode_domains",
      value: ["xn--bcher-kva.example"],
      updatedByAdminId: adminId,
    });

    const allowedRes = await invokeRouteHandler(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", {
        method: "POST",
        ip: "198.51.100.35",
        body: { targetUrl: "https://xn--bcher-kva.example/info" },
      }),
    );
    expect(allowedRes.status).toBe(201);

    const stillBlockedRes = await invokeRouteHandler(
      postShortenerCreate,
      createNextRequest("/api/shortener/create", {
        method: "POST",
        ip: "198.51.100.36",
        body: { targetUrl: "https://\u0435bio.my.id/phish" },
      }),
    );
    expect(stillBlockedRes.status).toBe(400);
  });
});
