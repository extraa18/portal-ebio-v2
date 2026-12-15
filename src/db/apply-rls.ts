import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { config } from "dotenv";
import postgres from "postgres";
import { logSafeError } from "../lib/safe-log";

// Load .env.local first, fallback to .env
config({ path: ".env.local" });
config({ path: ".env" });

async function applyRls() {
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DIRECT_URL or DATABASE_URL must be set before applying RLS & Storage SQL.");
  }

  const sqlPath = resolve(process.cwd(), "src/db/rls.sql");
  const sqlScript = readFileSync(sqlPath, "utf-8");

  const client = postgres(connectionString, { prepare: false, max: 1 });

  try {
    console.log("Applying src/db/rls.sql (RLS policies, updated_at triggers, Storage buckets)...");
    await client.unsafe(sqlScript);
    console.log("RLS, triggers, and Storage buckets applied successfully.");
  } finally {
    await client.end();
  }
}

applyRls().catch((err) => {
  logSafeError("[db:rls] Failed to apply RLS & Storage SQL:", err);
  process.exit(1);
});
