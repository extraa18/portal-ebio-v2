import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { logSafeError } from "../lib/safe-log";
import { seedDatabase } from "./seed-runner";

// Load .env.local first, fallback to .env
config({ path: ".env.local" });
config({ path: ".env" });

async function runSeed() {
  const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DIRECT_URL or DATABASE_URL must be set before running db:seed.");
  }

  const client = postgres(connectionString, { prepare: false, max: 1 });
  const db = drizzle(client);

  try {
    console.log(
      "Seeding ticket_counters, default settings (idempotent — existing admin values preserved), and initial admin...",
    );
    const result = await seedDatabase(db, {
      initialAdminEmail: process.env.SEED_INITIAL_ADMIN_EMAIL,
      initialAdminName: process.env.SEED_INITIAL_ADMIN_NAME,
    });

    if (result.seededInitialAdmin) {
      console.log(
        `Initial super-admin ensured (${process.env.SEED_INITIAL_ADMIN_EMAIL?.trim().toLowerCase()}).`,
      );
    }
    if (result.warning) {
      console.warn(`\n⚠️  ${result.warning}\n`);
    }

    console.log(`Seed completed successfully (active super-admins: ${result.activeAdminCount}).`);
  } finally {
    await client.end();
  }
}

runSeed().catch((err) => {
  logSafeError("[db:seed] Seed failed:", err);
  process.exit(1);
});
