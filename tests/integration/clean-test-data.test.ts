import { spawn } from "node:child_process";
import http from "node:http";
import type { AddressInfo } from "node:net";
import postgres from "postgres";
import { describe, expect, it } from "vitest";
import {
  assertWriteHostConfirmation,
  parseCleanTestDataArgs,
  parseDatabaseTarget,
} from "@/db/clean-test-data";
import seedItems from "@/db/seed-data/inventory.json";

const SUPABASE_MINIMAL_SHIM = `
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY, email text, email_confirmed_at timestamptz DEFAULT now());
CREATE OR REPLACE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid; $$;
CREATE SCHEMA IF NOT EXISTS storage;
CREATE TABLE IF NOT EXISTS storage.buckets (id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL DEFAULT false, file_size_limit bigint, allowed_mime_types text[]);
CREATE TABLE IF NOT EXISTS storage.objects (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text NOT NULL, name text NOT NULL);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
`;

function deriveDbUrl(
  baseUrl: string,
  dbName: string,
  creds?: { username: string; password: string },
): string {
  const parsed = new URL(baseUrl);
  parsed.pathname = `/${dbName}`;
  if (creds) {
    parsed.username = creds.username;
    parsed.password = creds.password;
  }
  return parsed.toString();
}

function runNpmScript(
  script: string,
  args: string[],
  env: Record<string, string>,
): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";
    const cliArgs = args.length > 0 ? ["run", script, "--", ...args] : ["run", script];
    const child = spawn(npmBin, cliArgs, {
      cwd: process.cwd(),
      shell: process.platform === "win32",
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", reject);
    child.on("close", (status) => {
      resolve({ status, stdout, stderr });
    });
  });
}

function startMockStorageServer(initialBuckets: Record<string, string[]>) {
  const store = new Map<string, Set<string>>();
  for (const [bucket, paths] of Object.entries(initialBuckets)) {
    store.set(bucket, new Set(paths));
  }

  const server = http.createServer((req, res) => {
    const url = req.url ?? "";
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(Buffer.from(c)));
    req.on("end", () => {
      const bodyText = Buffer.concat(chunks).toString("utf8");
      const json = bodyText ? (JSON.parse(bodyText) as Record<string, unknown>) : {};

      // List objects: POST /storage/v1/object/list/<bucket>
      const listMatch = url.match(/^\/storage\/v1\/object\/list\/([^/?]+)/);
      if (req.method === "POST" && listMatch) {
        const bucket = decodeURIComponent(listMatch[1]!);
        const prefix = String(json.prefix ?? "").replace(/^\/+|\/+$/g, "");
        const limit = Number(json.limit ?? 500);
        const offset = Number(json.offset ?? 0);

        const entries = new Map<
          string,
          { name: string; id: string | null; metadata: Record<string, unknown> | null }
        >();
        for (const fullPath of store.get(bucket) ?? []) {
          const rest = prefix
            ? fullPath.startsWith(`${prefix}/`)
              ? fullPath.slice(prefix.length + 1)
              : null
            : fullPath;
          if (!rest) continue;

          const slashIdx = rest.indexOf("/");
          if (slashIdx === -1) {
            entries.set(rest, {
              name: rest,
              id: `id-${fullPath}`,
              metadata: { size: 128 },
            });
          } else {
            const folderName = rest.slice(0, slashIdx);
            if (!entries.has(folderName)) {
              entries.set(folderName, { name: folderName, id: null, metadata: null });
            }
          }
        }

        const page = [...entries.values()]
          .sort((a, b) => a.name.localeCompare(b.name))
          .slice(offset, offset + limit);

        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(page));
        return;
      }

      // Delete objects: DELETE /storage/v1/object/<bucket>
      const delMatch = url.match(/^\/storage\/v1\/object\/([^/?]+)$/);
      if (req.method === "DELETE" && delMatch) {
        const bucket = decodeURIComponent(delMatch[1]!);
        const prefixes = Array.isArray(json.prefixes) ? (json.prefixes as string[]) : [];
        const bucketSet = store.get(bucket);
        const deleted: Array<{ name: string }> = [];
        if (bucketSet) {
          for (const p of prefixes) {
            if (bucketSet.delete(p)) {
              deleted.push({ name: p });
            }
          }
        }
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify(deleted));
        return;
      }

      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ message: "Not found", url, method: req.method }));
    });
  });

  return {
    store,
    start: () =>
      new Promise<string>((resolve) => {
        server.listen(0, "127.0.0.1", () => {
          const addr = server.address() as AddressInfo;
          resolve(`http://127.0.0.1:${addr.port}`);
        });
      }),
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections?.();
        server.close((err) => (err ? reject(err) : resolve()));
      }),
  };
}

describe("db:clean-test-data — flag guards, project-ref extraction, host redaction & ephemeral Postgres cleanup", () => {
  it("parses flags strictly (default dry-run), extracts project ref for pooler/direct/none, and never leaks username or password", () => {
    expect(parseCleanTestDataArgs([])).toEqual({
      write: false,
      confirmHost: null,
      confirmRef: null,
    });
    expect(parseCleanTestDataArgs(["--dry-run"])).toEqual({
      write: false,
      confirmHost: null,
      confirmRef: null,
    });
    expect(
      parseCleanTestDataArgs([
        "--write",
        "--confirm-host=aws-0-ap-southeast-1.pooler.supabase.com",
        "--confirm-ref=abcprojref123",
      ]),
    ).toEqual({
      write: true,
      confirmHost: "aws-0-ap-southeast-1.pooler.supabase.com",
      confirmRef: "abcprojref123",
    });
    expect(() => parseCleanTestDataArgs(["--write", "--dry-run"])).toThrow();
    expect(() => parseCleanTestDataArgs(["--confirm-host"])).toThrow();
    expect(() => parseCleanTestDataArgs(["--confirm-ref"])).toThrow();
    expect(() => parseCleanTestDataArgs(["--confirm-ref="])).toThrow();
    expect(() => parseCleanTestDataArgs(["--force"])).toThrow();

    // 1. Pooler URL with postgres.<ref> username
    const poolerTarget = parseDatabaseTarget(
      "postgresql://postgres.poolerref987:ULTRA_SECRET_PASS_999@aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres?pgbouncer=true",
    );
    expect(poolerTarget).toEqual({
      host: "aws-0-ap-southeast-1.pooler.supabase.com",
      port: "6543",
      dbName: "postgres",
      projectRef: "poolerref987",
      display: "aws-0-ap-southeast-1.pooler.supabase.com:6543/postgres",
    });
    expect(poolerTarget.display).not.toContain("ULTRA_SECRET_PASS_999");
    expect(poolerTarget.display).not.toContain("postgres.poolerref987");

    // 2. Direct URL with db.<ref>.supabase.co hostname
    const directTarget = parseDatabaseTarget(
      "postgresql://postgres:DIRECT_SECRET_888@db.directref456.supabase.co:5432/postgres",
    );
    expect(directTarget).toEqual({
      host: "db.directref456.supabase.co",
      port: "5432",
      dbName: "postgres",
      projectRef: "directref456",
      display: "db.directref456.supabase.co:5432/postgres",
    });
    expect(directTarget.display).not.toContain("DIRECT_SECRET_888");
    expect(directTarget.display).not.toContain("postgres:");

    // 3. URL without project ref
    const localTarget = parseDatabaseTarget("postgresql://postgres:localpass@127.0.0.1:5432/ebio");
    expect(localTarget).toEqual({
      host: "127.0.0.1",
      port: "5432",
      dbName: "ebio",
      projectRef: null,
      display: "127.0.0.1:5432/ebio",
    });

    // Confirmation checks: both host AND ref required and must match
    expect(() => assertWriteHostConfirmation(poolerTarget, null, "poolerref987")).toThrow(
      /--confirm-host=/,
    );
    expect(() =>
      assertWriteHostConfirmation(poolerTarget, "other.example.com", "poolerref987"),
    ).toThrow(/tidak cocok/i);
    expect(() =>
      assertWriteHostConfirmation(poolerTarget, "aws-0-ap-southeast-1.pooler.supabase.com", null),
    ).toThrow(/--confirm-ref=/);
    expect(() =>
      assertWriteHostConfirmation(
        poolerTarget,
        "aws-0-ap-southeast-1.pooler.supabase.com",
        "wrongref000",
      ),
    ).toThrow(/tidak cocok/i);
    expect(() =>
      assertWriteHostConfirmation(
        poolerTarget,
        "AWS-0-AP-SOUTHEAST-1.POOLER.SUPABASE.COM",
        "POOLERREF987",
      ),
    ).not.toThrow();

    // URL without detectable project ref must refuse --write even if caller passes a ref
    expect(() => assertWriteHostConfirmation(localTarget, "127.0.0.1", "anything")).toThrow(
      /project ref/i,
    );
  });

  it("runs dry-run safely, refuses write without ref or with wrong host/ref, then cleans test rows + inventory-proofs while preserving catalog (incl. inactive Tripod), settings (incl. telegram_routing), admins, and running db:verify", async () => {
    const baseUrl = process.env.DATABASE_URL!;
    const adminUrl = deriveDbUrl(baseUrl, "postgres");
    const tempDbName = `ebio_clean_test_${Date.now()}`;
    const tempNoRefUrl = deriveDbUrl(baseUrl, tempDbName);
    const refToken = `testref${Date.now().toString().slice(-6)}`;
    const refRole = `postgres.${refToken}`;
    const refRolePass = "Ephemeral_Ref_Pass_DoNotLog_777";
    const tempRefUrl = deriveDbUrl(baseUrl, tempDbName, {
      username: refRole,
      password: refRolePass,
    });
    const parsedTemp = new URL(tempRefUrl);
    const expectedDisplay = `${parsedTemp.hostname}:${parsedTemp.port || "5432"}/${tempDbName}`;
    const expectedHost = parsedTemp.hostname;

    const mockStorage = startMockStorageServer({
      "inventory-proofs": [
        "proofs/loan-1-test.webp",
        "proofs/loan-2-test.jpg",
        "proofs/.emptyFolderPlaceholder",
        "root-orphan-proof.jpg",
      ],
      "inventory-catalog": ["items/keep-this-catalog-photo.webp"],
    });
    const storageUrl = await mockStorage.start();

    const admin = postgres(adminUrl, { max: 1, prepare: false, onnotice: () => {} });
    try {
      await admin.unsafe(`CREATE DATABASE "${tempDbName}"`);
      await admin.unsafe(`DROP ROLE IF EXISTS "${refRole}"`);
      await admin.unsafe(`CREATE ROLE "${refRole}" LOGIN PASSWORD '${refRolePass}' SUPERUSER`);
      const shimClient = postgres(tempNoRefUrl, { max: 1, prepare: false, onnotice: () => {} });
      try {
        await shimClient.unsafe(SUPABASE_MINIMAL_SHIM);
      } finally {
        await shimClient.end();
      }

      const baseCliEnv = {
        NEXT_PUBLIC_SUPABASE_URL: storageUrl,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local_clean_test",
        SUPABASE_SERVICE_ROLE_KEY: "sb_service_role_local_clean_test",
        SEED_INITIAL_ADMIN_EMAIL: "superadmin@ebio.test",
        SEED_INITIAL_ADMIN_NAME: "Super Admin Uji",
        VERIFY_SKIP_LIVE_ANON_API: "1",
      };
      const noRefCliEnv = {
        ...baseCliEnv,
        DATABASE_URL: tempNoRefUrl,
        DIRECT_URL: tempNoRefUrl,
      };
      const refCliEnv = {
        ...baseCliEnv,
        DATABASE_URL: tempRefUrl,
        DIRECT_URL: tempRefUrl,
      };

      expect((await runNpmScript("db:migrate", [], refCliEnv)).status).toBe(0);
      expect((await runNpmScript("db:rls", [], refCliEnv)).status).toBe(0);
      expect((await runNpmScript("db:seed", [], refCliEnv)).status).toBe(0);

      // Populate realistic catalog (28 active + 1 inactive Tripod) and test data across all 7 cleared tables
      const sql = postgres(tempNoRefUrl, { max: 1, prepare: false, onnotice: () => {} });
      try {
        await sql`
          update public.settings
          set value = '{"groups":[{"chatId":"-100999888777","threadId":42,"label":"Grup Uji"}]}'::jsonb
          where key = 'telegram_routing'
        `;
        await sql`
          insert into public.admins (email, name, role, active)
          values ('operator@ebio.test', 'Operator Uji', 'operator', true)
        `;

        const [tripodRow] = await sql<Array<{ id: number }>>`
          insert into public.inventory_items (name, category, stock_total, condition, active)
          values ('Tripod', 'Elektronik', 1, 'baik', false)
          returning id
        `;

        for (const item of seedItems) {
          await sql`
            insert into public.inventory_items (name, category, storage_location, stock_total, condition, description, active)
            values (
              ${item.name},
              ${item.category},
              ${item.storageLocation ?? null},
              ${item.stockTotal},
              ${item.condition},
              ${item.description ?? null},
              ${item.active}
            )
          `;
        }
        const [activeSample] = await sql<Array<{ id: number }>>`
          select id from public.inventory_items where active = true order by id asc limit 1
        `;

        const [srtTicket] = await sql<Array<{ id: number }>>`
          insert into public.tickets (code, public_token, service, status, title, requester_name, requester_contact)
          values ('SRT-0001', 'abcdefgh', 'surat', 'baru', 'Surat Uji', 'Budi', '081234567890')
          returning id
        `;
        const [invTicket] = await sql<Array<{ id: number }>>`
          insert into public.tickets (code, public_token, service, status, title, requester_name, requester_contact)
          values ('INV-0001', 'jkmnpqrs', 'inventaris', 'diproses', 'Pinjam Uji', 'Siti', '081298765432')
          returning id
        `;
        await sql`
          insert into public.ticket_events (ticket_id, type, actor_type, actor_name, note, is_public)
          values (${srtTicket!.id}, 'created', 'requester', 'Budi', 'Catatan uji', false),
                 (${invTicket!.id}, 'created', 'requester', 'Siti', 'Catatan uji inv', false)
        `;
        await sql`
          insert into public.telegram_notifications (ticket_id, notification_type, chat_id, payload_html, status)
          values (${srtTicket!.id}, 'new_ticket', '-100999888777', '<b>Uji</b>', 'pending'),
                 (null, 'overdue_reminder', '-100999888777', '<b>Reminder Uji</b>', 'sent')
        `;
        const [loan] = await sql<Array<{ id: number }>>`
          insert into public.loans (ticket_id, borrower_name, borrower_contact, purpose, borrow_date, due_date, return_photo_path, status)
          values (${invTicket!.id}, 'Siti', '081298765432', 'Uji alat', current_date, current_date + 1, 'proofs/loan-1-test.webp', 'returned')
          returning id
        `;
        await sql`
          insert into public.loan_items (loan_id, item_id, qty)
          values (${loan!.id}, ${tripodRow!.id}, 1),
                 (${loan!.id}, ${activeSample!.id}, 1)
        `;

        const [linkRow] = await sql<Array<{ id: number }>>`
          insert into public.links (slug, target_url, title, click_count)
          values ('uji-link', 'https://example.com', 'Link Uji', 1)
          returning id
        `;
        await sql`
          insert into public.link_clicks (link_id, device, ip_hash)
          values (${linkRow!.id}, 'mobile', 'hash-uji-123')
        `;
        await sql`
          insert into public.link_daily_stats (link_id, stat_date, total_clicks, unique_visitors)
          values (${linkRow!.id}, current_date, 1, 1)
        `;
        await sql`
          insert into public.rate_limits (key, count, reset_at)
          values ('ticket:hash-uji', 3, now() + interval '1 hour')
        `;
        await sql`
          update public.ticket_counters set last_number = 5
        `;

        const [beforeSettingsCnt] = await sql<Array<{ cnt: number }>>`
          select count(*)::int as cnt from public.settings
        `;

        // 0. URL without project ref: dry-run reports undetectable ref; --write is refused
        const noRefDry = await runNpmScript("db:clean-test-data", [], noRefCliEnv);
        expect(noRefDry.status, `${noRefDry.stdout}\n${noRefDry.stderr}`).toBe(0);
        expect(noRefDry.stdout).toMatch(/tidak terdeteksi/i);
        const noRefWrite = await runNpmScript(
          "db:clean-test-data",
          ["--write", `--confirm-host=${expectedHost}`, `--confirm-ref=${refToken}`],
          noRefCliEnv,
        );
        expect(noRefWrite.status).not.toBe(0);
        expect(`${noRefWrite.stdout}\n${noRefWrite.stderr}`).toMatch(/project ref/i);
        expect((await sql`select id from public.tickets`).length).toBe(2);

        // 1. Default DRY-RUN with pooler-style ref: prints target host:port/db & ref (NO full username, NO password), deletes NOTHING
        const dryRes = await runNpmScript("db:clean-test-data", [], refCliEnv);
        expect(dryRes.status, `${dryRes.stdout}\n${dryRes.stderr}`).toBe(0);
        expect(dryRes.stdout).toContain(expectedDisplay);
        expect(dryRes.stdout).toContain(refToken);
        expect(dryRes.stdout).toContain("DRY-RUN");
        expect(dryRes.stdout).toMatch(/tickets\s*:\s*2 baris/);
        expect(dryRes.stdout).toMatch(/loans\s*:\s*1 baris/);
        expect(dryRes.stdout).toMatch(/loan_items\s*:\s*2 baris/);
        expect(dryRes.stdout).toMatch(/ticket_events\s*:\s*2 baris/);
        expect(dryRes.stdout).toMatch(/telegram_notifications\s*:\s*2 baris/);
        expect(dryRes.stdout).toMatch(/link_clicks\s*:\s*1 baris/);
        expect(dryRes.stdout).toMatch(/rate_limits\s*:\s*1 baris/);
        expect(dryRes.stdout).toMatch(/inventory-proofs\s*:\s*3 objek/);
        const dryCombined = `${dryRes.stdout}\n${dryRes.stderr}`;
        expect(dryCombined).not.toContain(refRolePass);
        expect(dryCombined).not.toContain(refRole);
        expect((await sql`select id from public.tickets`).length).toBe(2);
        expect(mockStorage.store.get("inventory-proofs")?.size).toBe(4);

        // 2. --write WITHOUT --confirm-host or --confirm-ref must FAIL and delete nothing
        const noConfirmRes = await runNpmScript("db:clean-test-data", ["--write"], refCliEnv);
        expect(noConfirmRes.status).not.toBe(0);
        expect(`${noConfirmRes.stdout}\n${noConfirmRes.stderr}`).toContain("--confirm-host=");
        expect((await sql`select id from public.tickets`).length).toBe(2);

        const noRefFlagRes = await runNpmScript(
          "db:clean-test-data",
          ["--write", `--confirm-host=${expectedHost}`],
          refCliEnv,
        );
        expect(noRefFlagRes.status).not.toBe(0);
        expect(`${noRefFlagRes.stdout}\n${noRefFlagRes.stderr}`).toContain("--confirm-ref=");
        expect((await sql`select id from public.tickets`).length).toBe(2);

        // 3. --write with WRONG --confirm-host or WRONG --confirm-ref must FAIL and delete nothing
        const wrongHostRes = await runNpmScript(
          "db:clean-test-data",
          ["--write", "--confirm-host=wrong-host.invalid", `--confirm-ref=${refToken}`],
          refCliEnv,
        );
        expect(wrongHostRes.status).not.toBe(0);
        expect(`${wrongHostRes.stdout}\n${wrongHostRes.stderr}`).toMatch(/tidak cocok/i);
        expect((await sql`select id from public.tickets`).length).toBe(2);

        const wrongRefRes = await runNpmScript(
          "db:clean-test-data",
          ["--write", `--confirm-host=${expectedHost}`, "--confirm-ref=wrongref000"],
          refCliEnv,
        );
        expect(wrongRefRes.status).not.toBe(0);
        expect(`${wrongRefRes.stdout}\n${wrongRefRes.stderr}`).toMatch(/tidak cocok/i);
        expect((await sql`select id from public.tickets`).length).toBe(2);
        expect(mockStorage.store.get("inventory-proofs")?.size).toBe(4);

        // 4. --write with MATCHING --confirm-host AND --confirm-ref succeeds and runs db:verify
        const writeRes = await runNpmScript(
          "db:clean-test-data",
          ["--write", `--confirm-host=${expectedHost}`, `--confirm-ref=${refToken}`],
          refCliEnv,
        );
        expect(writeRes.status, `${writeRes.stdout}\n${writeRes.stderr}`).toBe(0);
        expect(writeRes.stdout).toContain("Ringkasan Sebelum vs Sesudah:");
        expect(writeRes.stdout).toContain(refToken);
        expect(writeRes.stdout).not.toContain(refRole);
        expect(writeRes.stdout).not.toContain(refRolePass);
        expect(writeRes.stdout).toContain("Menjalankan npm run db:verify...");
        expect(writeRes.stdout).toContain("Transaction Pooler + Drizzle OK:");

        const [afterCleared] = await sql<Array<Record<string, number>>>`
          select
            (select count(*)::int from public.tickets) as tickets,
            (select count(*)::int from public.loans) as loans,
            (select count(*)::int from public.loan_items) as loan_items,
            (select count(*)::int from public.ticket_events) as ticket_events,
            (select count(*)::int from public.telegram_notifications) as telegram_notifications,
            (select count(*)::int from public.link_clicks) as link_clicks,
            (select count(*)::int from public.rate_limits) as rate_limits
        `;
        expect(afterCleared).toEqual({
          tickets: 0,
          loans: 0,
          loan_items: 0,
          ticket_events: 0,
          telegram_notifications: 0,
          link_clicks: 0,
          rate_limits: 0,
        });

        const countersAfter = await sql<Array<{ service: string; last_number: number }>>`
          select service::text as service, last_number from public.ticket_counters order by service
        `;
        expect(countersAfter).toHaveLength(4);
        expect(countersAfter.every((c) => Number(c.last_number) === 0)).toBe(true);

        const invAfter = await sql<Array<{ name: string; active: boolean }>>`
          select name, active from public.inventory_items
        `;
        expect(invAfter).toHaveLength(29);
        expect(invAfter.filter((r) => r.active)).toHaveLength(28);
        expect(invAfter.filter((r) => !r.active).map((r) => r.name)).toEqual(["Tripod"]);

        const [afterSettingsCnt] = await sql<Array<{ cnt: number }>>`
          select count(*)::int as cnt from public.settings
        `;
        expect(afterSettingsCnt?.cnt).toBe(beforeSettingsCnt?.cnt);
        const [routingRow] = await sql<Array<{ value: { groups: Array<{ chatId: string }> } }>>`
          select value from public.settings where key = 'telegram_routing'
        `;
        expect(routingRow?.value.groups[0]?.chatId).toBe("-100999888777");
        expect((await sql`select id from public.admins`).length).toBe(2);
        expect((await sql`select id from public.links`).length).toBe(1);
        expect((await sql`select id from public.link_daily_stats`).length).toBe(1);

        const remainingProofs = [...(mockStorage.store.get("inventory-proofs") ?? [])];
        expect(remainingProofs).toEqual(["proofs/.emptyFolderPlaceholder"]);
        expect([...(mockStorage.store.get("inventory-catalog") ?? [])]).toEqual([
          "items/keep-this-catalog-photo.webp",
        ]);
      } finally {
        await sql.end();
      }
    } finally {
      await mockStorage.close();
      await admin
        .unsafe(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${tempDbName}' AND pid <> pg_backend_pid()`,
        )
        .catch(() => {});
      await admin.unsafe(`DROP DATABASE IF EXISTS "${tempDbName}"`).catch(() => {});
      await admin.unsafe(`DROP ROLE IF EXISTS "${refRole}"`).catch(() => {});
      await admin.end();
    }
  }, 90_000);
});
