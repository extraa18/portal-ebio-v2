import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as relations from "./relations";
import * as schema from "./schema";

const fullSchema = { ...schema, ...relations };

export type Database = PostgresJsDatabase<typeof fullSchema>;

const globalForDb = globalThis as unknown as {
  postgresClient?: ReturnType<typeof postgres>;
  drizzleDb?: Database;
};

/**
 * Lazily returns a singleton Drizzle instance backed by postgres.js.
 * Uses `prepare: false` so it works cleanly behind Supabase Transaction Pooler (PgBouncer).
 */
export function getDb(): Database {
  if (globalForDb.drizzleDb) {
    return globalForDb.drizzleDb;
  }

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL environment variable is not set.");
  }

  const client =
    globalForDb.postgresClient ??
    postgres(connectionString, {
      // Required for Supabase Supavisor Transaction Pooler (port 6543):
      // - `prepare: false` disables named prepared statements across pooled backends.
      // - `max_pipeline: 1` & `scheduler: false` are CRITICAL on postgres@4.x because
      //   wire pipelining (default 100 in v4) deadlocks Supavisor under concurrent queries (DEC-020).
      prepare: false,
      max_pipeline: 1,
      scheduler: false,
      fetch_types: false,
      max: process.env.NODE_ENV === "production" ? 5 : 10,
      idle_timeout: 10,
      connect_timeout: 15,
      query_timeout: 15,
      max_lifetime: 300,
    });

  const db = drizzle(client, { schema: fullSchema });

  // Cache singleton pool across warm Serverless invocations in BOTH dev and production
  // to avoid creating a fresh TCP+TLS handshake to Supabase on every getDb() call (DEC-018).
  globalForDb.postgresClient = client;
  globalForDb.drizzleDb = db;

  return db;
}

export { schema, relations };
