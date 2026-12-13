import { beforeEach, describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { inventoryItems, loanItems, loans, tickets } from "@/db/schema";
import { getTodayWibDateString } from "@/modules/forms/validators";
import { sendOverdueInventoryReminders } from "@/modules/inventory/service";
import {
  enqueueNewTicketTelegramNotification,
  processTelegramRetryQueue,
  saveTelegramRouting,
} from "@/modules/telegram/queue";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import { resetAndSeedTestDb } from "../helpers/db";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

function addDaysIso(iso: string, delta: number): string {
  const dt = new Date(`${iso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

/**
 * Verifies every HTML tag in Telegram HTML subset is strictly balanced and
 * no entity (&amp;, &lt;, &gt;, &quot;) is truncated mid-sequence.
 */
function assertValidTelegramHtml(html: string): void {
  expect(html.length).toBeLessThanOrEqual(4096);
  // No broken/unterminated tag at the end or dangling '<'
  expect(html).not.toMatch(/<[^>]*$/);
  // No dangling/unterminated HTML entity (every '&' must start a complete valid entity)
  const strippedEntities = html.replace(/&(?:amp|lt|gt|quot|#\d+|#x[0-9a-fA-F]+);/g, "");
  expect(strippedEntities).not.toContain("&");

  const stack: string[] = [];
  const tagRe = /<\/?([a-zA-Z]+)(?:\s+[^>]*)?>/g;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(html)) !== null) {
    const raw = match[0]!;
    const name = match[1]!.toLowerCase();
    if (raw.startsWith("</")) {
      expect(stack.pop(), `mismatched closing tag </${name}>`).toBe(name);
    } else {
      stack.push(name);
    }
  }
  expect(stack, "unclosed HTML tags remain").toEqual([]);
}

describe("F-17 — Safe Telegram HTML Truncation & Batched Overdue Reminders", () => {
  let adminId: number;

  beforeEach(async () => {
    const seeded = await resetAndSeedTestDb();
    adminId = seeded.admin.id;
    await saveTelegramRouting(
      {
        surat: { chatId: "-100171717171", threadId: 1, enabled: true },
        desain: { chatId: "-100171717171", threadId: 2, enabled: true },
        konsul: { chatId: "", threadId: null, enabled: false },
        inventaris: { chatId: "-100171717171", threadId: 4, enabled: true },
      },
      adminId,
    );
  });

  it("delivers a 6,000-character Request Desain brief with < > & without breaking tags/entities or inline buttons", async () => {
    const db = getDb();
    const specialChunk = 'Desain <Banner> & "Poster" R&D > 100% — ';
    const longText = specialChunk.repeat(160); // > 6,000 chars of raw text with < > & "
    expect(longText.length).toBeGreaterThan(6000);

    const token = generatePublicTrackingToken();
    const [ticket] = await db
      .insert(tickets)
      .values({
        code: "DSN-1701",
        publicToken: token,
        service: "desain",
        status: "baru",
        title: "Campaign Besar <E-BIO> & PENS",
        department: "MEDFO",
        dueDate: addDaysIso(getTodayWibDateString(), 10),
        requesterName: "Rina <Desain>",
        requesterContact: "6281234567890",
        payload: {
          departemen: "MEDFO",
          namaKegiatan: "Campaign Besar <E-BIO> & PENS",
          temaKegiatan: longText.slice(0, 1200),
          taglineKegiatan: longText.slice(0, 1200),
          tujuanKegiatan: longText.slice(0, 1800),
          jenisDesain: ["Feed Instagram", "Poster / Pamflet", "Banner / Spanduk"],
          dipublikasiDi: ["Instagram E-BIO", "Website PENS"],
          tanggalPublikasi: addDaysIso(getTodayWibDateString(), 10),
          caption: longText.slice(0, 1800),
          keteranganTambahan: longText.slice(0, 1800),
          referensiDesain: [
            "https://drive.google.com/file/d/ref1?a=1&b=2",
            "https://drive.google.com/file/d/ref2?c=3&d=4",
          ],
          namaPj: "Rina <Desain>",
          nrpPj: "2122600001",
          kontakPj: "6281234567890",
          namaKetupel: "Dimas & Tim",
          nrpKetupel: "2122600002",
        },
      })
      .returning();

    const enqueued = await enqueueNewTicketTelegramNotification({
      ticket: ticket!,
      origin: "https://portal-ebio.test",
    });
    expect(enqueued.enqueued).toBe(true);
    if (!enqueued.enqueued) return;

    const delivery = await processTelegramRetryQueue({ onlyId: enqueued.notificationId });
    expect(delivery.sent).toBe(1);
    expect(delivery.failed).toBe(0);

    const sendCalls = testFetchMocks.telegram.calls.filter((c) => c.method === "sendMessage");
    expect(sendCalls).toHaveLength(1);
    const html = String(sendCalls[0]?.body.text ?? "");
    expect(html.length).toBeLessThanOrEqual(3950);
    assertValidTelegramHtml(html);
    // Preserves tokenized tracking URL even when body is truncated
    expect(html).toContain(`/lacak/DSN-1701-${token}`);
    // Inline keyboard remains valid with Ambil, Selesai, and Buka di Admin
    const markup = sendCalls[0]?.body.reply_markup as {
      inline_keyboard?: Array<Array<{ text: string; callback_data?: string; url?: string }>>;
    };
    expect(markup?.inline_keyboard?.length).toBeGreaterThanOrEqual(2);
    expect(markup?.inline_keyboard?.[0]?.map((b) => b.callback_data)).toEqual([
      `ticket:claim:${ticket!.id}`,
      `ticket:complete:${ticket!.id}`,
    ]);
  });

  it("splits 20 overdue inventory loans into batches of 8-10 loans/message so all reminders deliver cleanly <= 4096 chars", async () => {
    const db = getDb();
    const todayWib = getTodayWibDateString();
    const [item] = await db
      .insert(inventoryItems)
      .values({
        name: "Proyektor <HD> & Kabel",
        category: "Elektronik",
        stockTotal: 30,
        active: true,
      })
      .returning();

    for (let i = 1; i <= 20; i++) {
      const code = `INV-${String(i).padStart(4, "0")}`;
      const [t] = await db
        .insert(tickets)
        .values({
          code,
          publicToken: generatePublicTrackingToken(),
          service: "inventaris",
          status: "diproses",
          title: `Seminar Besar <Batch> & Workshop Kegiatan Organisasi E-BIO #${i}`,
          department: "MEDFO",
          dueDate: addDaysIso(todayWib, -2),
          requesterName: `Peminjam Uji #${i}`,
          requesterContact: "6281234567890",
          payload: {},
        })
        .returning();

      const [loan] = await db
        .insert(loans)
        .values({
          ticketId: t!.id,
          borrowerName: `Peminjam Uji #${i}`,
          borrowerContact: "6281234567890",
          department: "MEDFO",
          purpose: `Seminar Besar <Batch> & Workshop Kegiatan Organisasi E-BIO #${i}`,
          borrowDate: addDaysIso(todayWib, -5),
          dueDate: addDaysIso(todayWib, -2),
          status: "borrowed",
        })
        .returning();

      await db.insert(loanItems).values({ loanId: loan!.id, itemId: item!.id, qty: 1 });
    }

    const res = await sendOverdueInventoryReminders("https://portal-ebio.test");
    expect(res.overdueCount).toBe(20);
    // 20 loans split into 8-10 per message -> 2 or 3 messages, all sent cleanly
    expect(res.sent).toBeGreaterThanOrEqual(2);
    expect(res.sent).toBeLessThanOrEqual(3);

    const sendCalls = testFetchMocks.telegram.calls.filter((c) => c.method === "sendMessage");
    expect(sendCalls).toHaveLength(res.sent);
    for (const call of sendCalls) {
      const text = String(call.body.text ?? "");
      expect(text.length).toBeLessThanOrEqual(3950);
      assertValidTelegramHtml(text);
    }
  });
});
