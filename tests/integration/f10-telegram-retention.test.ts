import { beforeEach, describe, expect, it } from "vitest";
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { telegramNotifications, tickets } from "@/db/schema";
import { setSettingValue } from "@/lib/settings";
import { DEFAULT_RETENTION_POLICY, runDataRetentionCleanup } from "@/modules/admin/retention";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { resetAndSeedTestDb } from "../helpers/db";

describe("F-10 — Telegram Notifications PII Anonymization & 180-Day Purge", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    await setSettingValue({
      key: "retention_policy",
      value: { ...DEFAULT_RETENTION_POLICY, dryRunOnly: false },
    });
  });

  it("anonymizes payload_html & reply_markup for anonymized tickets, purges sent/failed rows > 180d (including ticket_id NULL overdue_reminder), and respects dryRun + idempotency", async () => {
    const db = getDb();

    // 1. Already-anonymized ticket (e.g. from prior retention run) with un-anonymized pending/recent notification
    const [preAnonymizedTicket] = await db
      .insert(tickets)
      .values({
        code: "SRT-1001",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "selesai",
        title: "Tiket Sudah Dianonimkan Sebelumnya",
        requesterName: null,
        requesterContact: null,
        payload: { perihal: "Arsip" },
        retainPermanently: false,
        completedAt: sql`now() - interval '200 days'`,
        contactAnonymizedAt: sql`now() - interval '10 days'`,
      })
      .returning();

    const [notifPreAnon] = await db
      .insert(telegramNotifications)
      .values({
        ticketId: preAnonymizedTicket!.id,
        notificationType: "new_ticket",
        chatId: "-1001111111111",
        payloadHtml: "<b>[SRT-1001]</b> PJ: Budi Rahasia WA: 081234561001",
        replyMarkup: { inline_keyboard: [[{ text: "Lacak", url: "https://portal.ebio.test" }]] },
        status: "sent",
        sentAt: sql`now() - interval '10 days'`,
        createdAt: sql`now() - interval '10 days'`,
      })
      .returning();

    // 2. Ticket becoming eligible for anonymization NOW (completed 200d ago) with recent sent notification (30d ago)
    const [freshlyEligibleTicket] = await db
      .insert(tickets)
      .values({
        code: "SRT-1002",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "selesai",
        title: "Tiket Baru Masuk Batas Anonimisasi",
        requesterName: "Siti Rahasia",
        requesterContact: "6281234561002",
        payload: { namaPj: "Siti Rahasia", kontakPj: "6281234561002" },
        retainPermanently: false,
        completedAt: sql`now() - interval '200 days'`,
      })
      .returning();

    const [notifFreshAnon] = await db
      .insert(telegramNotifications)
      .values({
        ticketId: freshlyEligibleTicket!.id,
        notificationType: "new_ticket",
        chatId: "-1001111111111",
        payloadHtml: "<b>[SRT-1002]</b> PJ: Siti Rahasia WA: 081234561002",
        replyMarkup: { inline_keyboard: [[{ text: "Buka", url: "https://portal.ebio.test" }]] },
        status: "sent",
        sentAt: sql`now() - interval '30 days'`,
        createdAt: sql`now() - interval '30 days'`,
      })
      .returning();

    // 3. Old `overdue_reminder` (`ticket_id IS NULL`) > 180 days ago (`sent`) -> MUST be purged!
    const [oldOverdueSent] = await db
      .insert(telegramNotifications)
      .values({
        ticketId: null,
        notificationType: "overdue_reminder",
        chatId: "-1001111111111",
        payloadHtml: "<b>OVERDUE</b> PJ: Dimas 081299999999",
        replyMarkup: null,
        status: "sent",
        sentAt: sql`now() - interval '200 days'`,
        createdAt: sql`now() - interval '200 days'`,
      })
      .returning();

    // 4. Old `failed` notification > 180 days ago (`ticket_id IS NULL`) -> MUST be purged!
    const [oldFailed] = await db
      .insert(telegramNotifications)
      .values({
        ticketId: null,
        notificationType: "overdue_reminder",
        chatId: "-1001111111111",
        payloadHtml: "<b>OVERDUE FAILED</b> PJ: Eko 081288888888",
        replyMarkup: null,
        status: "failed",
        createdAt: sql`now() - interval '210 days'`,
      })
      .returning();

    // 5. Recent `overdue_reminder` (30d ago) & `retain_permanently=true` ticket notification (200d ago) -> MUST be preserved!
    const [recentOverdue] = await db
      .insert(telegramNotifications)
      .values({
        ticketId: null,
        notificationType: "overdue_reminder",
        chatId: "-1001111111111",
        payloadHtml: "<b>OVERDUE RECENT</b>",
        replyMarkup: null,
        status: "sent",
        sentAt: sql`now() - interval '30 days'`,
        createdAt: sql`now() - interval '30 days'`,
      })
      .returning();

    const [heldTicket] = await db
      .insert(tickets)
      .values({
        code: "SRT-1003",
        publicToken: generatePublicTrackingToken(),
        service: "surat",
        status: "selesai",
        title: "Tiket Ditahan",
        requesterName: "Arsip Held",
        requesterContact: "6281234561003",
        payload: { namaPj: "Arsip Held" },
        retainPermanently: true,
        completedAt: sql`now() - interval '220 days'`,
      })
      .returning();

    const [notifHeld] = await db
      .insert(telegramNotifications)
      .values({
        ticketId: heldTicket!.id,
        notificationType: "new_ticket",
        chatId: "-1001111111111",
        payloadHtml: "<b>[SRT-1003]</b> PJ: Arsip Held",
        replyMarkup: { inline_keyboard: [] },
        status: "sent",
        sentAt: sql`now() - interval '220 days'`,
        createdAt: sql`now() - interval '220 days'`,
      })
      .returning();

    // 1. Dry-run MUST report counts WITHOUT mutating any telegram_notifications row
    const dry = (await runDataRetentionCleanup({ dryRun: true })) as {
      anonymizedTelegramNotifications?: number;
      purgedTelegramNotifications?: number;
    };
    expect(dry.anonymizedTelegramNotifications).toBe(2); // notifPreAnon + notifFreshAnon
    expect(dry.purgedTelegramNotifications).toBe(2); // oldOverdueSent + oldFailed

    const [checkPreDry] = await db
      .select()
      .from(telegramNotifications)
      .where(eq(telegramNotifications.id, notifPreAnon!.id));
    expect(checkPreDry?.payloadHtml).toContain("Budi Rahasia");

    // 2. Real execution
    const actual = (await runDataRetentionCleanup({ dryRun: false })) as {
      anonymizedTelegramNotifications?: number;
      purgedTelegramNotifications?: number;
    };
    expect(actual.anonymizedTelegramNotifications).toBe(2);
    expect(actual.purgedTelegramNotifications).toBe(2);

    // Anonymized notifications have zero PII & null replyMarkup
    for (const id of [notifPreAnon!.id, notifFreshAnon!.id]) {
      const [row] = await db
        .select()
        .from(telegramNotifications)
        .where(eq(telegramNotifications.id, id));
      expect(row?.payloadHtml).toBe("[ANONYMIZED]");
      expect(row?.replyMarkup).toBeNull();
    }

    // Old sent/failed overdue_reminder rows (> 180d) are PURGED
    expect(
      (
        await db
          .select()
          .from(telegramNotifications)
          .where(eq(telegramNotifications.id, oldOverdueSent!.id))
      ).length,
    ).toBe(0);
    expect(
      (
        await db
          .select()
          .from(telegramNotifications)
          .where(eq(telegramNotifications.id, oldFailed!.id))
      ).length,
    ).toBe(0);

    // Recent overdue & retain_permanently=true notification are PRESERVED
    expect(
      (
        await db
          .select()
          .from(telegramNotifications)
          .where(eq(telegramNotifications.id, recentOverdue!.id))
      ).length,
    ).toBe(1);
    const [heldAfter] = await db
      .select()
      .from(telegramNotifications)
      .where(eq(telegramNotifications.id, notifHeld!.id));
    expect(heldAfter?.payloadHtml).toContain("Arsip Held");

    // 3. Second consecutive run is strictly idempotent (0 anonymized, 0 purged)
    const secondRun = (await runDataRetentionCleanup({ dryRun: false })) as {
      anonymizedTelegramNotifications?: number;
      purgedTelegramNotifications?: number;
    };
    expect(secondRun.anonymizedTelegramNotifications).toBe(0);
    expect(secondRun.purgedTelegramNotifications).toBe(0);
  });
});
