import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { GET as exportConfigJson } from "@/app/api/admin/export/config/route";
import { getDb } from "@/db";
import { links, settings, tickets } from "@/db/schema";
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

    // Inject a stray unknown secret setting, a legacy removed support_contact row (F-44), AND a secret-like nested key inside an allowed setting
    await db.insert(settings).values([
      {
        key: "stray_api_secret_token",
        value: {
          apiKey: "sb_secret_LEAKED_KEY_99999",
          botToken: "987654321:AAH_FAKE_TELEGRAM_BOT_TOKEN_SECRET_VALUE",
          dbPassword: "SuperSecretDbPassword123!",
        },
        description: "Stray row that must NEVER appear in config export",
      },
      {
        key: "support_contact",
        value: { name: "Legacy Dead Support", whatsapp: "6281111111111" },
        description: "Legacy removed key (F-44) must NOT be in export allowlist",
      },
    ]);
    await db
      .insert(settings)
      .values({
        key: "message_templates",
        value: {
          surat: {
            intro: "Halo Sekretaris",
            webhookSecret: "SHOULD_BE_STRIPPED_SECRET",
            embeddedJwt:
              "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.signaturevalue123",
          },
        },
      })
      .onConflictDoUpdate({
        target: settings.key,
        set: {
          value: {
            surat: {
              intro: "Halo Sekretaris",
              webhookSecret: "SHOULD_BE_STRIPPED_SECRET",
              embeddedJwt:
                "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.signaturevalue123",
            },
          },
        },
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

    // Must never leak ticket PII, runtime secrets, stray unknown setting rows, or embedded tokens/keys
    expect(rawText).not.toContain("6281299997001");
    expect(rawText).not.toContain("2122607001");
    expect(rawText).not.toContain("Nama Rahasia Peminta");
    expect(rawText).not.toContain("TEST_BOT_TOKEN");
    expect(rawText).not.toContain("stray_api_secret_token");
    expect(rawText).not.toContain("support_contact");
    expect(rawText).not.toContain("Legacy Dead Support");
    expect(rawText).not.toContain("sb_secret_LEAKED_KEY_99999");
    expect(rawText).not.toContain("AAH_FAKE_TELEGRAM_BOT_TOKEN_SECRET_VALUE");
    expect(rawText).not.toContain("SuperSecretDbPassword123!");
    expect(rawText).not.toContain("SHOULD_BE_STRIPPED_SECRET");
    expect(rawText).not.toContain("eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9");
  });

  it("ships a weekly encrypted pg_dump GitHub Actions workflow using IPv4 Session Pooler and documents private repo, read-only role, password manager & Storage export in HANDOVER.md", () => {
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
    // Must document & enforce IPv4 Session Pooler (port 5432, pooler.supabase.com)
    expect(yaml).toMatch(/Session Pooler/i);
    expect(yaml).toMatch(/IPv4/i);
    expect(yaml).toContain(":6543");
    // Ensure secret VALUES are never echoed directly
    expect(yaml).not.toMatch(/echo\s+.*\$(\{)?SUPABASE_BACKUP_DB_URL/);
    expect(yaml).not.toMatch(/echo\s+.*\$(\{)?BACKUP_ENCRYPTION_PASSPHRASE/);
    expect(yaml).not.toMatch(/echo\s+.*\$\{\{\s*secrets\./);

    // HANDOVER.md must document Session Pooler IPv4, read-only DB role, org password manager, mandatory Private repo, and Storage catalog photo export
    const handover = fs.readFileSync(path.resolve(process.cwd(), "HANDOVER.md"), "utf-8");
    expect(handover).toMatch(/Session Pooler.*IPv4|IPv4.*Session Pooler/i);
    expect(handover).toContain("ebio_backup_ro");
    expect(handover).toMatch(/pengelola kata sandi organisasi/i);
    expect(handover).toMatch(/wajib.*private|berstatus.*private/i);
    expect(handover).toMatch(/inventory-catalog/i);
    expect(handover).toMatch(/ekspor foto katalog|mengunduh foto katalog/i);
  });
});
