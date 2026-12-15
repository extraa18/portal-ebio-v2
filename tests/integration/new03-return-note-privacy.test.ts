import { execSync, spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { POST as submitReturnRoute } from "@/app/api/inventory/returns/route";
import { getDb } from "@/db";
import { inventoryItems, loans, telegramNotifications, ticketEvents, tickets } from "@/db/schema";
import { setSettingValue } from "@/lib/settings";
import { DEFAULT_RETENTION_POLICY, runDataRetentionCleanup } from "@/modules/admin/retention";
import { rotateTicketPublicToken, updateAdminTicket } from "@/modules/admin/service";
import { adminUpdateLoanStatus, createInventoryLoan } from "@/modules/inventory/service";
import { buildPublicTrackingPath } from "@/modules/tickets/tracking-token";
import { resetAndSeedTestDb } from "../helpers/db";

const MINIMAL_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01,
  0x00, 0x01, 0x00, 0x00, 0xff, 0xdb, 0x00, 0x43, 0x00, 0x08, 0x06, 0x06, 0x07, 0x06, 0x05, 0x08,
  0x07, 0x07, 0x07, 0x09, 0x09, 0x08, 0x0a, 0x0c, 0x14, 0x0d, 0x0c, 0x0b, 0x0b, 0x0c, 0x19, 0x12,
  0x13, 0x0f, 0x14, 0x1d, 0x1a, 0x1f, 0x1e, 0x1d, 0x1a, 0x1c, 0x1c, 0x20, 0x24, 0x2e, 0x27, 0x20,
  0x22, 0x2c, 0x23, 0x1c, 0x1c, 0x28, 0x37, 0x29, 0x2c, 0x30, 0x31, 0x34, 0x34, 0x34, 0x1f, 0x27,
  0x39, 0x3d, 0x38, 0x32, 0x3c, 0x2e, 0x33, 0x34, 0x32, 0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01,
  0x00, 0x01, 0x01, 0x01, 0x11, 0x00, 0xff, 0xc4, 0x00, 0x14, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x08, 0xff, 0xc4, 0x00, 0x14,
  0x10, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f, 0x00, 0xff, 0xd9,
]);

async function getFreePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      if (!addr || typeof addr === "string") {
        server.close(() => reject(new Error("Failed to allocate free port")));
        return;
      }
      const { port } = addr;
      server.close(() => resolvePort(port));
    });
  });
}

async function waitForServerReady(baseUrl: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.status > 0) return;
    } catch {
      // keep waiting
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`next start did not become ready at ${baseUrl} within ${timeoutMs}ms`);
}

describe("NEW-03 (D8 & D9) — Return Condition Note Never Public on /lacak & Full +181d Anonymization", () => {
  let serverProc: ChildProcess | null = null;
  let baseUrl = "";

  beforeAll(async () => {
    const cwd = process.cwd();
    const buildIdPath = path.join(cwd, ".next", "BUILD_ID");
    if (process.env.SKIP_NEXT_BUILD_FOR_HTTP_TEST !== "1" || !fs.existsSync(buildIdPath)) {
      execSync("npm run build", {
        cwd,
        stdio: "pipe",
        env: {
          ...process.env,
          NEXT_PUBLIC_APP_URL: "https://portal-ebio.test",
          NEXT_PUBLIC_SUPABASE_URL: "https://staging-mock.supabase.test",
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key_local",
        },
      });
    }

    const port = await getFreePort();
    baseUrl = `http://127.0.0.1:${port}`;
    const nextCli = path.join(cwd, "node_modules", "next", "dist", "bin", "next");

    serverProc = spawn(
      process.execPath,
      [nextCli, "start", "-H", "127.0.0.1", "-p", String(port)],
      {
        cwd,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
        env: {
          ...process.env,
          NODE_ENV: "production",
          DATABASE_URL: process.env.DATABASE_URL!,
          DIRECT_URL: process.env.DATABASE_URL!,
          NEXT_PUBLIC_APP_URL: baseUrl,
          NEXT_PUBLIC_SUPABASE_URL: "https://staging-mock.supabase.test",
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_key_local",
          IP_HASH_SALT: process.env.IP_HASH_SALT!,
        },
      },
    );
    await waitForServerReady(baseUrl);
  }, 180_000);

  afterAll(async () => {
    if (serverProc && !serverProc.killed) {
      serverProc.kill("SIGTERM");
      await new Promise((r) => setTimeout(r, 300));
      if (!serverProc.killed) serverProc.kill("SIGKILL");
    }
  });

  it("keeps return_condition_note off public /lacak (real HTTP), splits admin loan notes to isPublic=false, and erases all PII copies across loans, ticket_events, and telegram_notifications at +181 days", async () => {
    const { admin } = await resetAndSeedTestDb();
    const db = getDb();

    const [item] = await db
      .insert(inventoryItems)
      .values({
        name: "Proyektor Uji NEW03",
        category: "Elektronik",
        stockTotal: 5,
        condition: "baik",
        active: true,
      })
      .returning();

    // 1. Requester loan + requester return with canary PII in returnConditionNote
    const canaryRequesterName = "Siti Canary Pengembali";
    const canaryRequesterPhone = "081277778888";
    const canaryReturnNote = `Dikembalikan oleh ${canaryRequesterName} (${canaryRequesterPhone}) lensa aman`;

    const loan1 = await createInventoryLoan({
      department: "MEDFO",
      purpose: "Dokumentasi Uji NEW03",
      borrowDate: "2026-12-20",
      dueDate: "2026-12-22",
      borrowerName: "Peminjam Satu",
      borrowerContact: "081234569876",
      note: "Diambil oleh Titip Canary (081211110000)",
      items: [{ itemId: item!.id, qty: 1 }],
      origin: baseUrl,
    });
    expect(loan1.ok).toBe(true);
    if (!loan1.ok) throw new Error("loan1 failed");

    const [t1Row] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.code, loan1.result.ticket.code));
    expect(t1Row).toBeTruthy();

    // Seed a Telegram notification with canary PII for loan1
    await db.insert(telegramNotifications).values({
      ticketId: t1Row!.id,
      notificationType: "new_ticket",
      chatId: "-1001234567890",
      payloadHtml: `<b>Peminjam:</b> ${canaryRequesterName} / ${canaryRequesterPhone}`,
      status: "sent",
    });

    // Submit public return via real route handler with canary returnConditionNote
    const fd = new FormData();
    fd.set("ticketCode", loan1.result.ticket.code);
    fd.set("phoneLast4", "9876");
    fd.set("returnConditionNote", canaryReturnNote);
    fd.set("photo", new File([MINIMAL_JPEG], "proof.jpg", { type: "image/jpeg" }));

    const returnRes = await submitReturnRoute(
      new Request(`${baseUrl}/api/inventory/returns`, {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.77" },
        body: fd,
      }) as unknown as Parameters<typeof submitReturnRoute>[0],
    );
    expect(returnRes.status).toBe(200);

    // Add an internal admin note containing canary PII + a token rotation audit log (must survive!)
    const canaryInternalNote = "Koordinasi WA Rina Internal (081244443333)";
    const noteRes = await updateAdminTicket({
      ticketId: t1Row!.id,
      admin,
      note: canaryInternalNote,
      isPublicNote: false,
    });
    expect(noteRes.ok).toBe(true);

    const rotRes = await rotateTicketPublicToken({ ticketId: t1Row!.id, admin });
    expect(rotRes.ok).toBe(true);
    if (!rotRes.ok) throw new Error("rotate failed");

    // Verify loan1.returnConditionNote is STILL preserved in `loans` prior to 180d anonymization
    const [loan1RowBefore] = await db.select().from(loans).where(eq(loans.id, loan1.result.loanId));
    expect(loan1RowBefore?.returnConditionNote).toBe(canaryReturnNote);

    // Verify public /lacak via REAL HTTP (`next start`) NEVER exposes returnConditionNote or internal note
    const lacakRes = await fetch(`${baseUrl}${rotRes.detail.trackingPath}`, {
      headers: { "x-vercel-forwarded-for": "198.51.100.78" },
    });
    expect(lacakRes.status).toBe(200);
    const lacakHtml = await lacakRes.text();
    expect(lacakHtml).toContain(loan1.result.ticket.code);
    expect(lacakHtml).not.toContain(canaryRequesterName);
    expect(lacakHtml).not.toContain(canaryRequesterPhone);
    expect(lacakHtml).not.toContain("Catatan kondisi:");
    expect(lacakHtml).not.toContain(canaryInternalNote);

    // 2. Second loan: admin manual `mark_returned` with free-text note containing canary PII
    const canaryAdminLoanNote = "Diterima manual dari Budi Manual (081266665555)";
    const loan2 = await createInventoryLoan({
      department: "PSDM",
      purpose: "Pelatihan Uji NEW03",
      borrowDate: "2026-12-20",
      dueDate: "2026-12-22",
      borrowerName: "Peminjam Dua",
      borrowerContact: "081234565555",
      items: [{ itemId: item!.id, qty: 1 }],
      origin: baseUrl,
    });
    expect(loan2.ok).toBe(true);
    if (!loan2.ok) throw new Error("loan2 failed");

    const manualReturn = await adminUpdateLoanStatus({
      loanId: loan2.result.loanId,
      action: "mark_returned",
      adminId: admin.id,
      adminName: admin.name,
      note: canaryAdminLoanNote,
    });
    expect(manualReturn.ok).toBe(true);

    // Verify public /lacak via REAL HTTP for loan2 also NEVER exposes admin free-text note
    const [t2Row] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.code, loan2.result.ticket.code));
    const lacak2Path = buildPublicTrackingPath(t2Row!.code, t2Row!.publicToken);
    const lacak2Res = await fetch(`${baseUrl}${lacak2Path}`, {
      headers: { "x-vercel-forwarded-for": "198.51.100.79" },
    });
    expect(lacak2Res.status).toBe(200);
    const lacak2Html = await lacak2Res.text();
    expect(lacak2Html).not.toContain("Budi Manual");
    expect(lacak2Html).not.toContain("081266665555");

    // 3. Inject legacy pre-R10 requester & admin status_changed events containing PII to verify historical cleanup
    const legacyRequesterCanary = "Legacy Andi (081233332222)";
    const legacyAdminInvCanary = "Legacy AdminNote Dewi (081299991111)";
    await db.insert(ticketEvents).values([
      {
        ticketId: t1Row!.id,
        type: "status_changed",
        fromStatus: "diproses",
        toStatus: "selesai",
        actorType: "requester",
        actorName: "Peminta",
        note: `Barang dikembalikan beserta foto bukti. Catatan kondisi: ${legacyRequesterCanary}`,
        isPublic: true,
      },
      {
        ticketId: t2Row!.id,
        type: "status_changed",
        fromStatus: "diproses",
        toStatus: "selesai",
        actorType: "admin",
        actorAdminId: admin.id,
        actorName: admin.name,
        note: legacyAdminInvCanary,
        isPublic: true,
      },
    ]);

    // Move both completed tickets to +181 days ago and disable dryRunOnly
    await db
      .update(tickets)
      .set({
        completedAt: sql`now() - interval '181 days'`,
        createdAt: sql`now() - interval '185 days'`,
      })
      .where(sql`${tickets.id} in (${t1Row!.id}, ${t2Row!.id})`);

    await setSettingValue({
      key: "retention_policy",
      value: { ...DEFAULT_RETENTION_POLICY, dryRunOnly: false },
    });

    // Dry-run first: must count ticket_events to anonymize without mutating DB
    const drySummary = await runDataRetentionCleanup({
      dryRun: true,
      persistReport: false,
    });
    expect(drySummary.anonymizedTickets).toBe(2);
    expect(drySummary.anonymizedTicketEvents).toBeGreaterThanOrEqual(4);

    // Execute real retention at +181 days
    const execSummary = await runDataRetentionCleanup({
      dryRun: false,
      persistReport: false,
    });
    expect(execSummary.anonymizedTickets).toBe(2);
    expect(execSummary.anonymizedTicketEvents).toBeGreaterThanOrEqual(4);

    // Assert ZERO copies of any canary remain across `loans`, `ticket_events`, and `telegram_notifications`
    const allLoans = await db.select().from(loans);
    const loansBlob = JSON.stringify(allLoans);
    expect(loansBlob).not.toContain(canaryRequesterName);
    expect(loansBlob).not.toContain(canaryRequesterPhone);
    expect(loansBlob).not.toContain("Titip Canary");
    expect(loansBlob).not.toContain("Budi Manual");

    const allEvents = await db.select().from(ticketEvents);
    const eventsBlob = JSON.stringify(allEvents);
    expect(eventsBlob).not.toContain(canaryRequesterName);
    expect(eventsBlob).not.toContain(canaryRequesterPhone);
    expect(eventsBlob).not.toContain(canaryInternalNote);
    expect(eventsBlob).not.toContain("081244443333");
    expect(eventsBlob).not.toContain("Budi Manual");
    expect(eventsBlob).not.toContain("081266665555");
    expect(eventsBlob).not.toContain(legacyRequesterCanary);
    expect(eventsBlob).not.toContain(legacyAdminInvCanary);

    // Token rotation system audit log MUST remain intact (selective Option 1A)
    expect(eventsBlob).toContain("Tautan lacak publik diperbarui oleh");

    const allNotifs = await db.select().from(telegramNotifications);
    const notifsBlob = JSON.stringify(allNotifs);
    expect(notifsBlob).not.toContain(canaryRequesterName);
    expect(notifsBlob).not.toContain(canaryRequesterPhone);
  }, 180_000);
});
