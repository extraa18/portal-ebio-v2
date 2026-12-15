import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import { describe, expect, it } from "vitest";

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

function deriveDbUrl(baseUrl: string, dbName: string): string {
  const parsed = new URL(baseUrl);
  parsed.pathname = `/${dbName}`;
  return parsed.toString();
}

function runNpmScript(script: string, env: Record<string, string>) {
  const npmBin = process.platform === "win32" ? "npm.cmd" : "npm";
  return spawnSync(npmBin, ["run", script], {
    cwd: process.cwd(),
    encoding: "utf8",
    shell: process.platform === "win32",
    env: { ...process.env, ...env },
  });
}

describe("NEW-02 — db:migrate Pre-Check, db:verify Trigger Guard & Empty DB Pipeline", () => {
  it("stops db:migrate BEFORE drizzle-kit with a clear Indonesian message if public.tickets already has rows and lacks public_token", async () => {
    const baseUrl = process.env.DATABASE_URL!;
    const adminUrl = deriveDbUrl(baseUrl, "postgres");
    const tempDbName = `ebio_new02_pre_${Date.now()}`;
    const tempUrl = deriveDbUrl(baseUrl, tempDbName);

    const admin = postgres(adminUrl, { max: 1, prepare: false, onnotice: () => {} });
    try {
      await admin.unsafe(`CREATE DATABASE "${tempDbName}"`);
      const client = postgres(tempUrl, { max: 1, prepare: false, onnotice: () => {} });
      try {
        const m0 = fs.readFileSync(
          path.resolve(process.cwd(), "src/db/migrations/0000_flippant_hobgoblin.sql"),
          "utf8",
        );
        for (const stmt of m0.split("--> statement-breakpoint")) {
          if (stmt.trim()) await client.unsafe(stmt);
        }
        await client.unsafe(`
          INSERT INTO public.tickets (code, service, status, title, payload)
          VALUES ('SRT-0001', 'surat', 'baru', 'Tiket Lama Uji', '{}'::jsonb)
        `);
      } finally {
        await client.end();
      }

      const res = runNpmScript("db:migrate", {
        DATABASE_URL: tempUrl,
        DIRECT_URL: tempUrl,
      });

      expect(res.status).not.toBe(0);
      const output = `${res.stdout}\n${res.stderr}`;
      // Must fail in our Indonesian pre-check (NOT raw Drizzle SQLSTATE 23502 crash)
      expect(output).toContain("public_token");
      expect(output).toMatch(/berisi\s+1\s+baris|sudah berisi/i);
      expect(output).toMatch(/cadangan|backup/i);
      expect(output).not.toContain("DrizzleQueryError");
    } finally {
      await admin
        .unsafe(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${tempDbName}' AND pid <> pg_backend_pid()`,
        )
        .catch(() => {});
      await admin.unsafe(`DROP DATABASE IF EXISTS "${tempDbName}"`).catch(() => {});
      await admin.end();
    }
  }, 60_000);

  it("runs migrate -> verify (FAILS without guard trigger & recommends db:rls) -> rls -> verify (PASSES) on an empty database", async () => {
    const baseUrl = process.env.DATABASE_URL!;
    const adminUrl = deriveDbUrl(baseUrl, "postgres");
    const tempDbName = `ebio_new02_empty_${Date.now()}`;
    const tempUrl = deriveDbUrl(baseUrl, tempDbName);

    const admin = postgres(adminUrl, { max: 1, prepare: false, onnotice: () => {} });
    try {
      await admin.unsafe(`CREATE DATABASE "${tempDbName}"`);
      const shimClient = postgres(tempUrl, { max: 1, prepare: false, onnotice: () => {} });
      try {
        await shimClient.unsafe(SUPABASE_MINIMAL_SHIM);
      } finally {
        await shimClient.end();
      }

      const sharedEnv = {
        DATABASE_URL: tempUrl,
        DIRECT_URL: tempUrl,
        NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:1",
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local_verify_test",
        VERIFY_SKIP_LIVE_ANON_API: "1",
      };

      // 1. db:migrate on empty DB succeeds
      const migRes = runNpmScript("db:migrate", sharedEnv);
      expect(migRes.status, `db:migrate failed: ${migRes.stdout}\n${migRes.stderr}`).toBe(0);

      // 2. db:verify BEFORE db:rls MUST FAIL and recommend `npm run db:rls` because guard trigger is missing
      const verifyBefore = runNpmScript("db:verify", sharedEnv);
      expect(verifyBefore.status).not.toBe(0);
      const beforeOut = `${verifyBefore.stdout}\n${verifyBefore.stderr}`;
      expect(beforeOut).toContain("guard_ticket_public_token_change");
      expect(beforeOut).toContain("db:rls");

      // 3. db:rls applies RLS policies, buckets, and guard_ticket_public_token_change trigger
      const rlsRes = runNpmScript("db:rls", sharedEnv);
      expect(rlsRes.status, `db:rls failed: ${rlsRes.stdout}\n${rlsRes.stderr}`).toBe(0);

      // 4. db:verify AFTER db:rls MUST PASS
      const verifyAfter = runNpmScript("db:verify", sharedEnv);
      expect(
        verifyAfter.status,
        `db:verify failed: ${verifyAfter.stdout}\n${verifyAfter.stderr}`,
      ).toBe(0);
      expect(verifyAfter.stdout).toContain("guard_ticket_public_token_change");

      // 5. Removing ONLY the trigger (while RLS & buckets stay intact) MUST still make db:verify FAIL!
      const dropClient = postgres(tempUrl, { max: 1, prepare: false });
      try {
        await dropClient.unsafe(
          `DROP TRIGGER IF EXISTS guard_ticket_public_token_change ON public.tickets`,
        );
      } finally {
        await dropClient.end();
      }
      const verifyNoTrigger = runNpmScript("db:verify", sharedEnv);
      expect(verifyNoTrigger.status).not.toBe(0);
      const noTrigOut = `${verifyNoTrigger.stdout}\n${verifyNoTrigger.stderr}`;
      expect(noTrigOut).toContain("guard_ticket_public_token_change");
      expect(noTrigOut).toContain("db:rls");
    } finally {
      await admin
        .unsafe(
          `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${tempDbName}' AND pid <> pg_backend_pid()`,
        )
        .catch(() => {});
      await admin.unsafe(`DROP DATABASE IF EXISTS "${tempDbName}"`).catch(() => {});
      await admin.end();
    }
  }, 60_000);
});
