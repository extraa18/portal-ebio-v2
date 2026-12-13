import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import type { TestProject } from "vitest/node";

/**
 * Minimal Supabase compatibility shim so the repository's real `src/db/rls.sql`
 * (which references `anon`, `authenticated`, `auth.users`, `auth.uid()`,
 * `storage.buckets`, and `storage.objects`) executes verbatim on vanilla PostgreSQL.
 */
const SUPABASE_COMPAT_SHIM_SQL = `
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    CREATE ROLE anon NOLOGIN;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    CREATE ROLE authenticated NOLOGIN;
  END IF;
END $$;

CREATE SCHEMA IF NOT EXISTS auth;
CREATE TABLE IF NOT EXISTS auth.users (
  id uuid PRIMARY KEY,
  email text,
  email_confirmed_at timestamptz
);
CREATE OR REPLACE FUNCTION auth.uid()
RETURNS uuid
LANGUAGE sql
STABLE
AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

CREATE SCHEMA IF NOT EXISTS storage;
CREATE TABLE IF NOT EXISTS storage.buckets (
  id text PRIMARY KEY,
  name text NOT NULL,
  public boolean NOT NULL DEFAULT false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
CREATE TABLE IF NOT EXISTS storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket_id text NOT NULL,
  name text NOT NULL
);
ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT USAGE ON SCHEMA storage TO anon, authenticated;
`;

function findPgBinDir(): string | null {
  const fromEnv = process.env.PG_BIN?.trim();
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  const initdbExe = process.platform === "win32" ? "initdb.exe" : "initdb";
  const pathDirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  for (const dir of pathDirs) {
    if (fs.existsSync(path.join(dir, initdbExe))) {
      return dir;
    }
  }

  if (process.platform === "win32") {
    const pgRoot = "C:\\Program Files\\PostgreSQL";
    if (fs.existsSync(pgRoot)) {
      const versions = fs
        .readdirSync(pgRoot)
        .filter((v) => /^\d+$/.test(v))
        .sort((a, b) => Number(b) - Number(a));
      for (const ver of versions) {
        const binDir = path.join(pgRoot, ver, "bin");
        if (fs.existsSync(path.join(binDir, initdbExe))) {
          return binDir;
        }
      }
    }
  } else {
    const candidates = [
      "/usr/lib/postgresql/17/bin",
      "/usr/lib/postgresql/16/bin",
      "/usr/lib/postgresql/15/bin",
      "/opt/homebrew/opt/postgresql@17/bin",
      "/opt/homebrew/opt/postgresql@16/bin",
      "/usr/local/opt/postgresql/bin",
    ];
    for (const dir of candidates) {
      if (fs.existsSync(path.join(dir, initdbExe))) return dir;
    }
  }

  return null;
}

function pgTool(binDir: string, name: string): string {
  return path.join(binDir, process.platform === "win32" ? `${name}.exe` : name);
}

async function getFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        server.close(() => reject(new Error("Failed to allocate free TCP port.")));
        return;
      }
      const port = addr.port;
      server.close(() => resolvePort(port));
    });
  });
}

async function waitForPostgresReady(connectionUrl: string, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;

  while (Date.now() < deadline) {
    const client = postgres(connectionUrl, { max: 1, connect_timeout: 2, prepare: false });
    try {
      await client`select 1`;
      await client.end();
      return;
    } catch (err) {
      lastError = err;
      await client.end().catch(() => undefined);
      await new Promise((r) => setTimeout(r, 200));
    }
  }

  throw new Error(
    `Ephemeral PostgreSQL did not become ready within ${timeoutMs}ms: ${String(lastError)}`,
  );
}

async function applySchemaAndRls(databaseUrl: string): Promise<void> {
  const client = postgres(databaseUrl, { max: 1, prepare: false, onnotice: () => {} });
  try {
    const db = drizzle(client);
    const migrationsFolder = path.resolve(process.cwd(), "src/db/migrations");
    await migrate(db, { migrationsFolder });

    await client.unsafe(SUPABASE_COMPAT_SHIM_SQL);

    const rlsSqlPath = path.resolve(process.cwd(), "src/db/rls.sql");
    const rlsSql = fs.readFileSync(rlsSqlPath, "utf-8");
    await client.unsafe(rlsSql);
  } finally {
    await client.end();
  }
}

function setIsolatedTestEnv(databaseUrl: string): void {
  process.env.DATABASE_URL = databaseUrl;
  process.env.DIRECT_URL = databaseUrl;
  process.env.NEXT_PUBLIC_APP_URL = "https://portal-ebio.test";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://staging-mock.supabase.test";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test_key_local";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_secret_test_service_role_key_local";
  process.env.IP_HASH_SALT = "test_ip_hash_salt_at_least_32_characters_long";
  process.env.CRON_SECRET = "test_cron_secret_at_least_32_characters_long";
  process.env.TELEGRAM_BOT_TOKEN = "123456:TEST_BOT_TOKEN_MOCK";
  process.env.TELEGRAM_WEBHOOK_SECRET = "test_telegram_webhook_secret_32_chars";
  process.env.TURNSTILE_SECRET_KEY = "";
  process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY = "";
}

function withDatabaseName(baseUrl: string, dbName: string): string {
  const parsed = new URL(baseUrl);
  parsed.pathname = `/${dbName}`;
  return parsed.toString();
}

export default async function globalSetup(project: TestProject) {
  const externalAdminUrl = process.env.TEST_DATABASE_URL?.trim();

  // Mode A: External/CI PostgreSQL service (e.g. GitHub Actions `services: postgres`)
  if (externalAdminUrl) {
    const parsedHost = new URL(externalAdminUrl).hostname.toLowerCase();
    if (!["127.0.0.1", "localhost", "::1", "postgres"].includes(parsedHost)) {
      throw new Error(
        `Refusing to run integration tests against non-local TEST_DATABASE_URL host "${parsedHost}".`,
      );
    }

    const dbName = `ebio_it_${process.pid}_${Date.now()}`;
    const adminClient = postgres(externalAdminUrl, { max: 1, prepare: false });
    try {
      await adminClient.unsafe(`CREATE DATABASE "${dbName}"`);
    } finally {
      await adminClient.end();
    }

    const testDbUrl = withDatabaseName(externalAdminUrl, dbName);
    try {
      await applySchemaAndRls(testDbUrl);
    } catch (err) {
      const cleanup = postgres(externalAdminUrl, { max: 1, prepare: false });
      await cleanup.unsafe(`DROP DATABASE IF EXISTS "${dbName}"`).catch(() => undefined);
      await cleanup.end().catch(() => undefined);
      throw err;
    }

    setIsolatedTestEnv(testDbUrl);
    project.provide("testDatabaseUrl", testDbUrl);

    return async () => {
      const cleanup = postgres(externalAdminUrl, { max: 1, prepare: false });
      try {
        await cleanup.unsafe(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${dbName}' AND pid <> pg_backend_pid()`,
        );
        await cleanup.unsafe(`DROP DATABASE IF EXISTS "${dbName}"`);
      } finally {
        await cleanup.end();
      }
    };
  }

  // Mode B: Spawn an ephemeral local PostgreSQL instance (Windows/macOS/Linux)
  const pgBin = findPgBinDir();
  if (!pgBin) {
    throw new Error(
      "Could not find local PostgreSQL binaries (initdb/postgres) and TEST_DATABASE_URL is not set. " +
        "Install PostgreSQL locally, set PG_BIN, or provide TEST_DATABASE_URL.",
    );
  }

  const port = await getFreePort();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "ebio-it-pg-"));
  const logFile = path.join(dataDir, "postgres.log");

  execFileSync(
    pgTool(pgBin, "initdb"),
    ["-D", dataDir, "-U", "postgres", "--auth=trust", "--encoding=UTF8", "--no-locale"],
    { stdio: "pipe" },
  );

  const logFd = fs.openSync(logFile, "a");
  let pgProc: ChildProcess | null = null;
  try {
    pgProc = spawn(
      pgTool(pgBin, "postgres"),
      ["-D", dataDir, "-h", "127.0.0.1", "-p", String(port), "-c", "timezone=UTC"],
      {
        stdio: ["ignore", logFd, logFd],
        detached: process.platform !== "win32",
        windowsHide: true,
      },
    );
  } finally {
    fs.closeSync(logFd);
  }

  const adminUrl = `postgresql://postgres@127.0.0.1:${port}/postgres`;
  const dbName = "ebio_integration";
  const testDbUrl = `postgresql://postgres@127.0.0.1:${port}/${dbName}`;

  const stopAndClean = () => {
    try {
      execFileSync(pgTool(pgBin, "pg_ctl"), ["-D", dataDir, "-m", "immediate", "stop"], {
        stdio: "pipe",
        timeout: 10_000,
      });
    } catch {
      if (pgProc && !pgProc.killed) {
        pgProc.kill("SIGKILL");
      }
    }
    try {
      fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    } catch {
      // Best-effort temp cleanup
    }
  };

  try {
    await waitForPostgresReady(adminUrl);
    const adminClient = postgres(adminUrl, { max: 1, prepare: false });
    try {
      await adminClient.unsafe(`CREATE DATABASE "${dbName}"`);
    } finally {
      await adminClient.end();
    }

    await applySchemaAndRls(testDbUrl);
  } catch (err) {
    stopAndClean();
    throw err;
  }

  setIsolatedTestEnv(testDbUrl);
  project.provide("testDatabaseUrl", testDbUrl);

  return async () => {
    stopAndClean();
  };
}

declare module "vitest" {
  export interface ProvidedContext {
    testDatabaseUrl: string;
  }
}
