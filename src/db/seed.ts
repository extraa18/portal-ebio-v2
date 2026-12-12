import { config } from "dotenv";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { DEFAULT_SETTINGS, DEFAULT_TICKET_COUNTERS } from "./defaults";
import { admins, settings, ticketCounters } from "./schema";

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
    console.log("Seeding ticket_counters...");
    await db
      .insert(ticketCounters)
      .values([...DEFAULT_TICKET_COUNTERS])
      .onConflictDoNothing();

    console.log("Seeding default settings (idempotent — existing admin values are preserved)...");
    await db
      .insert(settings)
      .values(
        DEFAULT_SETTINGS.map((entry) => ({
          key: entry.key,
          value: entry.value,
          description: entry.description,
        })),
      )
      .onConflictDoNothing();

    const initialAdminEmail = process.env.SEED_INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
    const initialAdminName = process.env.SEED_INITIAL_ADMIN_NAME?.trim() || "Admin E-BIO";

    if (initialAdminEmail && initialAdminEmail !== "ebio.pens@example.com") {
      console.log(`Seeding initial super-admin (${initialAdminEmail})...`);
      await db
        .insert(admins)
        .values({
          email: initialAdminEmail,
          name: initialAdminName,
          role: "admin",
          active: true,
        })
        .onConflictDoNothing();
    } else {
      console.log(
        "Skipping initial admin seed (set SEED_INITIAL_ADMIN_EMAIL in .env.local to seed one).",
      );
    }

    console.log("Seed completed successfully.");
  } finally {
    await client.end();
  }
}

runSeed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
