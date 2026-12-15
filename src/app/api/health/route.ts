import { sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/db";
import { logSafeError } from "@/lib/safe-log";

export const dynamic = "force-dynamic";

/**
 * Lightweight health check endpoint (`GET /api/health`) verifying app responsiveness
 * and Supabase Postgres connectivity without exposing internal configuration or secrets.
 */
export async function GET() {
  const startedAt = Date.now();
  try {
    const db = getDb();
    await db.execute(sql`select 1`);
    return NextResponse.json(
      {
        ok: true,
        status: "healthy",
        database: "connected",
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      },
      {
        status: 200,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch (err) {
    logSafeError("[GET /api/health] Database connectivity check failed:", err);
    return NextResponse.json(
      {
        ok: false,
        status: "degraded",
        database: "unreachable",
        latencyMs: Date.now() - startedAt,
        timestamp: new Date().toISOString(),
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
