import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as postRotateToken } from "@/app/api/admin/tickets/[id]/rotate-token/route";
import { getDb } from "@/db";
import { admins, telegramNotifications, tickets } from "@/db/schema";
import * as adminService from "@/modules/admin/service";
import { SURAT_FORM_CONFIG } from "@/modules/forms/configs/surat";
import { createServiceTicket } from "@/modules/tickets/service";
import { asAdmin, TEST_OPERATOR } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

describe("NEW-09 — rotate-token updates pending Telegram outbox, checks role in service, and handles errors safely", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
  });

  it("enforces super-admin role directly inside rotateTicketPublicToken service (defense-in-depth)", async () => {
    const db = getDb();
    const [operator] = await db
      .select()
      .from(admins)
      .where(eq(admins.email, TEST_OPERATOR.email))
      .limit(1);
    expect(operator?.role).toBe("operator");

    const created = await createServiceTicket({
      config: SURAT_FORM_CONFIG,
      origin: "https://portal.ebio.test",
      validatedData: {
        departemen: "MEDFO",
        jenisSurat: "Undangan",
        namaKegiatan: "Uji Rotate Service RBAC",
        ditujukanUntuk: "Wadir",
        tanggalAcara: "2026-12-20",
        tempat: "Ruang Rapat",
        tanpaJamKhusus: true,
        jamMulai: "",
        jamSelesai: "",
        deadlineSurat: "2026-12-18",
        namaPj: "Budi",
        nrpPj: "2123600001",
        kontakPj: "6281234567890",
        namaKetupel: "Siti",
        nrpKetupel: "2123610001",
      },
    });

    const [beforeRow] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, created.ticket.id))
      .limit(1);

    // Calling the service directly with an operator AdminRow must be denied with 403
    const outcome = await adminService.rotateTicketPublicToken({
      ticketId: created.ticket.id,
      admin: operator!,
    });
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.status).toBe(403);
    }

    const [afterRow] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, created.ticket.id))
      .limit(1);
    expect(afterRow?.publicToken).toBe(beforeRow?.publicToken);
  });

  it("replaces old revoked token in pending telegram_notifications payloadHtml and replyMarkup upon rotation", async () => {
    const created = await createServiceTicket({
      config: SURAT_FORM_CONFIG,
      origin: "https://portal.ebio.test",
      validatedData: {
        departemen: "MEDFO",
        jenisSurat: "Undangan",
        namaKegiatan: "Uji Rotate Outbox Sync",
        ditujukanUntuk: "Wadir",
        tanggalAcara: "2026-12-20",
        tempat: "Ruang Rapat",
        tanpaJamKhusus: true,
        jamMulai: "",
        jamSelesai: "",
        deadlineSurat: "2026-12-18",
        namaPj: "Budi",
        nrpPj: "2123600001",
        kontakPj: "6281234567890",
        namaKetupel: "Siti",
        nrpKetupel: "2123610001",
      },
    });

    const db = getDb();
    const [beforeTicket] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, created.ticket.id))
      .limit(1);
    const oldToken = beforeTicket!.publicToken;
    const oldCodeWithToken = `${beforeTicket!.code}-${oldToken}`;

    // Insert a pending Telegram outbox row referencing the old token in both HTML and inline button URL
    const [pendingNotif] = await db
      .insert(telegramNotifications)
      .values({
        ticketId: created.ticket.id,
        notificationType: "new_ticket",
        chatId: "-1001122334455",
        payloadHtml: `<b>[${beforeTicket!.code}]</b> Lacak: https://portal.ebio.test/lacak/${oldCodeWithToken}`,
        replyMarkup: {
          inline_keyboard: [
            [
              {
                text: "Lacak Tiket",
                url: `https://portal.ebio.test/lacak/${oldCodeWithToken}`,
              },
            ],
          ],
        },
        status: "pending",
      })
      .returning();

    asAdmin();
    const res = await invokeRouteHandler(
      postRotateToken,
      createNextRequest(`/api/admin/tickets/${created.ticket.id}/rotate-token`, {
        method: "POST",
      }),
      { params: { id: String(created.ticket.id) } },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("no-store");

    const [afterTicket] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, created.ticket.id))
      .limit(1);
    const newToken = afterTicket!.publicToken;
    expect(newToken).not.toBe(oldToken);

    const [afterNotif] = await db
      .select()
      .from(telegramNotifications)
      .where(eq(telegramNotifications.id, pendingNotif!.id))
      .limit(1);

    expect(afterNotif?.payloadHtml).not.toContain(oldToken);
    expect(JSON.stringify(afterNotif?.replyMarkup ?? {})).not.toContain(oldToken);
    expect(afterNotif?.payloadHtml).toContain(`${beforeTicket!.code}-${newToken}`);
    expect(JSON.stringify(afterNotif?.replyMarkup ?? {})).toContain(
      `${beforeTicket!.code}-${newToken}`,
    );
  });

  it("catches unexpected DB/service errors in POST /api/admin/tickets/[id]/rotate-token and returns sanitized 500 JSON", async () => {
    asAdmin();

    const spy = vi
      .spyOn(adminService, "rotateTicketPublicToken")
      .mockRejectedValueOnce(new Error("Simulated DB timeout postgresql://user:secret@host/db"));

    try {
      const res = await invokeRouteHandler(
        postRotateToken,
        createNextRequest("/api/admin/tickets/999/rotate-token", { method: "POST" }),
        { params: { id: "999" } },
      );

      expect(res.status).toBe(500);
      expect(res.headers.get("cache-control")).toContain("no-store");
      const body = (await res.json()) as { ok: boolean; message: string };
      expect(body.ok).toBe(false);
      expect(body.message).not.toContain("postgresql://");
      expect(body.message).not.toContain("secret");
    } finally {
      spy.mockRestore();
    }
  });
});
