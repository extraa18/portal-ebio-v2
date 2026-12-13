import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as exportConfigJson } from "@/app/api/admin/export/config/route";
import { getDb } from "@/db";
import { links, tickets } from "@/db/schema";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { asAdmin, asOperator, clearTestSession } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

describe("F-07 — Super-Admin JSON Config/Shortlink Export & Weekly Encrypted Backup Workflow", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("enforces super-admin RBAC and exports settings + shortlinks JSON without PII or secrets", async () => {
    const db = getDb();
    await db.insert(links).values({
      slug: "backup-uji",
      targetUrl: "https://pens.ac.id/pengumuman",
      title: "Pengumuman Uji Backup",
      active: true,
    });
    await db.insert(tickets).values({
      code: "SRT-7001",
      publicToken: generatePublicTrackingToken(),
      service: "surat",
      status: "baru",
      title: "Tiket Rahasia Tidak Boleh Di Export Config",
      requesterName: "Nama Rahasia Peminta",
      requesterContact: "6281299997001",
      payload: { nrpPj: "2122607001" },
    });

    // 1. Anon -> 401
    clearTestSession();
    const anonRes = await invokeRouteHandler(
      exportConfigJson,
      createNextRequest("/api/admin/export/config", { method: "GET" }),
    );
    expect(anonRes.status).toBe(401);

    // 2. Operator -> 403
    asOperator();
    const opRes = await invokeRouteHandler(
      exportConfigJson,
      createNextRequest("/api/admin/export/config", { method: "GET" }),
    );
    expect(opRes.status).toBe(403);

    // 3. Super admin -> 200 valid JSON with settings + shortlinks and zero ticket PII/secrets
    asAdmin();
    const adminRes = await invokeRouteHandler(
      exportConfigJson,
      createNextRequest("/api/admin/export/config", { method: "GET" }),
    );
    expect(adminRes.status).toBe(200);
    expect(adminRes.headers.get("content-type")).toContain("application/json");
    expect(adminRes.headers.get("cache-control")).toBe("no-store");
    expect(adminRes.headers.get("content-disposition")).toMatch(
      /attachment;\s*filename="cadangan-konfigurasi-ebio-\d{4}-\d{2}-\d{2}\.json"/,
    );

    const rawText = await adminRes.text();
    const payload = JSON.parse(rawText) as {
      exportVersion: number;
      exportedAt: string;
      settings: Array<{ key: string; value: unknown }>;
      shortlinks: Array<{ slug: string; targetUrl: string; title: string | null }>;
    };

    expect(payload.exportVersion).toBe(1);
    expect(typeof payload.exportedAt).toBe("string");
    expect(payload.settings.length).toBeGreaterThanOrEqual(5);
    expect(payload.shortlinks.some((l) => l.slug === "backup-uji")).toBe(true);

    // Must never leak ticket PII or runtime secrets
    expect(rawText).not.toContain("6281299997001");
    expect(rawText).not.toContain("2122607001");
    expect(rawText).not.toContain("Nama Rahasia Peminta");
    expect(rawText).not.toContain("TEST_BOT_TOKEN");
  });

  it("ships a weekly encrypted pg_dump GitHub Actions workflow with artifact retention and failure alert", () => {
    const wfPath = path.resolve(process.cwd(), ".github/workflows/backup-db.yml");
    expect(fs.existsSync(wfPath), ".github/workflows/backup-db.yml must exist").toBe(true);

    const yaml = fs.readFileSync(wfPath, "utf-8");
    expect(yaml).toContain("schedule:");
    expect(yaml).toContain("cron:");
    expect(yaml).toContain("pg_dump");
    expect(yaml).toContain("SUPABASE_BACKUP_DB_URL");
    expect(yaml).toContain("BACKUP_ENCRYPTION_PASSPHRASE");
    expect(yaml).toContain("openssl enc");
    expect(yaml).toContain("retention-days:");
    expect(yaml).toContain("if: failure()");
    // Ensure secret VALUES are never echoed directly
    expect(yaml).not.toMatch(/echo\s+.*\$(\{)?SUPABASE_BACKUP_DB_URL/);
    expect(yaml).not.toMatch(/echo\s+.*\$(\{)?BACKUP_ENCRYPTION_PASSPHRASE/);
    expect(yaml).not.toMatch(/echo\s+.*\$\{\{\s*secrets\./);
  });
});
