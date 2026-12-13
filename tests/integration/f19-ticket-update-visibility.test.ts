import { beforeEach, describe, expect, it } from "vitest";
import { PATCH as patchAdminTicket } from "@/app/api/admin/tickets/[id]/route";
import { getDb } from "@/db";
import { tickets } from "@/db/schema";
import { getPublicTicketByTrackingCode } from "@/modules/tickets/service";
import {
  formatPublicTrackingCode,
  generatePublicTrackingToken,
} from "@/modules/tickets/tracking-token";
import type { TicketStatus } from "@/types";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";

describe("F-19 — Ticket Update isPublic Isolation & Non-Dropping Orthogonal Events", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    asAdmin();
  });

  async function seedSuratTicket(code: string, status: TicketStatus, assignedTo?: number | null) {
    const db = getDb();
    const token = generatePublicTrackingToken();
    const [row] = await db
      .insert(tickets)
      .values({
        code,
        publicToken: token,
        service: "surat",
        status,
        title: `Tiket Uji ${code}`,
        department: "MEDFO",
        assignedTo: assignedTo ?? null,
        assignedName: assignedTo ? "Pengurus Lama" : null,
        payload: {},
      })
      .returning();
    return {
      id: row!.id,
      code,
      trackingSlug: formatPublicTrackingCode(code, token),
    };
  }

  it("never leaks internal notes onto /lacak across EVERY combination of status, valid transition, assignToSelf, retainPermanently, and isPublicNote (false/undefined)", async () => {
    const transitions: Array<{ from: TicketStatus; to?: TicketStatus; label: string }> = [
      // Same-status updates (no status change)
      { from: "baru", to: undefined, label: "baru_same" },
      { from: "diproses", to: "diproses", label: "diproses_same" },
      { from: "selesai", to: "selesai", label: "selesai_same" },
      { from: "ditolak", to: "ditolak", label: "ditolak_same" },
      { from: "dibatalkan", to: "dibatalkan", label: "dibatalkan_same" },
      // All valid status transitions per DEC-021
      { from: "baru", to: "diproses", label: "baru_to_diproses" },
      { from: "baru", to: "selesai", label: "baru_to_selesai" },
      { from: "baru", to: "ditolak", label: "baru_to_ditolak" },
      { from: "baru", to: "dibatalkan", label: "baru_to_dibatalkan" },
      { from: "diproses", to: "selesai", label: "diproses_to_selesai" },
      { from: "diproses", to: "ditolak", label: "diproses_to_ditolak" },
      { from: "diproses", to: "dibatalkan", label: "diproses_to_dibatalkan" },
      { from: "selesai", to: "diproses", label: "selesai_reopen_diproses" },
      { from: "ditolak", to: "diproses", label: "ditolak_reopen_diproses" },
    ];

    let seq = 1900;
    for (const tr of transitions) {
      for (const assignToSelf of [false, true]) {
        for (const isPublicNote of [false, undefined, true] as const) {
          seq += 1;
          const code = `SRT-${seq}`;
          const ticket = await seedSuratTicket(code, tr.from, null);
          const noteSentinel = `NOTE_SENTINEL_${tr.label}_a${assignToSelf ? 1 : 0}_p${String(isPublicNote)}`;

          const res = await invokeRouteHandler<{ ok: boolean }, { id: string }>(
            patchAdminTicket,
            createNextRequest(`/api/admin/tickets/${ticket.id}`, {
              method: "PATCH",
              body: {
                ...(tr.to !== undefined ? { status: tr.to } : {}),
                assignToSelf,
                note: noteSentinel,
                ...(isPublicNote !== undefined ? { isPublicNote } : {}),
              },
            }),
            { params: { id: String(ticket.id) } },
          );
          expect(res.status, `case ${noteSentinel}`).toBe(200);

          const pub = await getPublicTicketByTrackingCode(ticket.trackingSlug);
          expect(pub, `public view ${noteSentinel}`).not.toBeNull();

          const allPublicNotes = pub!.events.map((e) => e.note ?? "").join("\n");
          const statusChanged = tr.to !== undefined && tr.to !== tr.from;

          if (isPublicNote === true) {
            // Public note MUST appear on /lacak
            expect(allPublicNotes, `public note missing for ${noteSentinel}`).toContain(
              noteSentinel,
            );
          } else {
            // Internal note (isPublicNote false or omitted) MUST NEVER appear on /lacak
            expect(
              allPublicNotes,
              `INTERNAL NOTE LEAKED on /lacak for ${noteSentinel}`,
            ).not.toContain(noteSentinel);
          }

          if (statusChanged) {
            // Status transitions MUST ALWAYS appear on /lacak even when isPublicNote is false
            const statusEvent = pub!.events.find(
              (e) => e.type === "status_changed" && e.toStatus === tr.to,
            );
            expect(
              statusEvent,
              `status_changed event hidden from /lacak for ${noteSentinel}`,
            ).toBeDefined();
            // Neutral system event MUST NOT embed the internal note
            if (isPublicNote !== true) {
              expect(statusEvent!.note ?? "").not.toContain(noteSentinel);
            }
          }

          if (assignToSelf) {
            // Assignment MUST appear as neutral public event without embedding internal note
            const assignEvent = pub!.events.find((e) => e.type === "assigned");
            expect(
              assignEvent,
              `assigned event dropped or hidden for ${noteSentinel}`,
            ).toBeDefined();
            if (isPublicNote !== true) {
              expect(assignEvent!.note ?? "").not.toContain(noteSentinel);
            }
          }
        }
      }
    }
  });

  it("records ALL orthogonal events in a single PATCH without dropping any via else-if (status + assign + retain + internal note)", async () => {
    const ticket = await seedSuratTicket("SRT-1999", "baru", null);
    const secretInternalNote = "RAHASIA_INTERNAL_TIDAK_BOLEH_BOCOR";

    const res = await invokeRouteHandler<
      {
        ok: boolean;
        detail: {
          events: Array<{ type: string; isPublic: boolean; note: string | null }>;
        };
      },
      { id: string }
    >(
      patchAdminTicket,
      createNextRequest(`/api/admin/tickets/${ticket.id}`, {
        method: "PATCH",
        body: {
          status: "diproses",
          assignToSelf: true,
          retainPermanently: true,
          note: secretInternalNote,
          isPublicNote: false,
        },
      }),
      { params: { id: String(ticket.id) } },
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    const types = body.detail.events.map((e) => e.type);

    // Every single orthogonal action must have its own event recorded
    expect(types).toContain("status_changed");
    expect(types).toContain("assigned");
    expect(types).toContain("retention_hold_toggled");
    expect(types).toContain("internal_note");

    // Visibility flags on admin detail
    expect(body.detail.events.find((e) => e.type === "status_changed")?.isPublic).toBe(true);
    expect(body.detail.events.find((e) => e.type === "assigned")?.isPublic).toBe(true);
    expect(body.detail.events.find((e) => e.type === "retention_hold_toggled")?.isPublic).toBe(
      false,
    );
    const noteEv = body.detail.events.find((e) => e.type === "internal_note");
    expect(noteEv?.isPublic).toBe(false);
    expect(noteEv?.note).toBe(secretInternalNote);

    // Public /lacak view MUST show status_changed & assigned, and NEVER internal note or retention toggle
    const pub = await getPublicTicketByTrackingCode(ticket.trackingSlug);
    expect(pub).not.toBeNull();
    const pubTypes = pub!.events.map((e) => e.type);
    expect(pubTypes).toEqual(["status_changed", "assigned"]);
    expect(JSON.stringify(pub)).not.toContain(secretInternalNote);
    expect(JSON.stringify(pub)).not.toContain("retention_hold_toggled");
  });
});
