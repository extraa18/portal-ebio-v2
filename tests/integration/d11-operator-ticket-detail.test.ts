import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET as getLoanProof } from "@/app/api/admin/inventory/loans/[id]/proof/route";
import { PATCH as patchAdminLoan } from "@/app/api/admin/inventory/loans/[id]/route";
import { POST as postRotateToken } from "@/app/api/admin/tickets/[id]/rotate-token/route";
import {
  GET as getAdminTicketById,
  PATCH as patchAdminTicketById,
} from "@/app/api/admin/tickets/[id]/route";
import { getDb } from "@/db";
import { inventoryItems, loans, tickets } from "@/db/schema";
import { SURAT_FORM_CONFIG } from "@/modules/forms/configs/surat";
import { createInventoryLoan } from "@/modules/inventory/service";
import { PROOFS_BUCKET } from "@/modules/inventory/storage";
import { createServiceTicket, getPublicTicketByTrackingCode } from "@/modules/tickets/service";
import { formatPublicTrackingCode } from "@/modules/tickets/tracking-token";
import { asOperator } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { createNextRequest, invokeRouteHandler } from "../helpers/http";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

const redirectMock = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => redirectMock(url),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));

function getFutureDateIso(daysAhead: number): string {
  return new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);
}

describe("D11 — Operator Ticket Detail Workflow (Balas WA, Foto Bukti, Ubah Status) Remains Functional", () => {
  beforeEach(async () => {
    redirectMock.mockClear();
    await resetAndSeedTestDb();
    testFetchMocks.resetAll();
  });

  it("allows operator to view /admin/tiket/[id] (WA contact, details), update status & notes, while blocking rotate-token", async () => {
    const created = await createServiceTicket({
      config: SURAT_FORM_CONFIG,
      origin: "https://portal.ebio.test",
      validatedData: {
        departemen: "MEDFO",
        jenisSurat: "Undangan",
        namaKegiatan: "Rapat Kerja E-BIO",
        ditujukanUntuk: "Wadir Kemahasiswaan",
        tanggalAcara: getFutureDateIso(10),
        tempat: "Ruang Rapat",
        tanpaJamKhusus: true,
        jamMulai: "",
        jamSelesai: "",
        deadlineSurat: getFutureDateIso(5),
        namaPj: "Budi Peminta",
        nrpPj: "2123600001",
        kontakPj: "6281234567890",
        namaKetupel: "Siti Ketupel",
        nrpKetupel: "2123610001",
      },
    });

    asOperator();

    // 1. Server page `/admin/tiket/[id]` renders cleanly for operator without redirecting
    const { default: AdminTicketDetailPage } =
      await import("@/app/(admin-panel)/admin/tiket/[id]/page");
    const element = await AdminTicketDetailPage({
      params: Promise.resolve({ id: String(created.ticket.id) }),
    });
    expect(element).toBeTruthy();
    expect(redirectMock).not.toHaveBeenCalled();

    // 2. GET /api/admin/tickets/[id] returns WA contact (`requesterContact`) for Balas via WA
    const getRes = await invokeRouteHandler<
      {
        ok: boolean;
        detail: {
          id: number;
          code: string;
          requesterName: string | null;
          requesterContact: string | null;
          status: string;
        };
      },
      { id: string }
    >(
      getAdminTicketById,
      createNextRequest(`/api/admin/tickets/${created.ticket.id}`, { method: "GET" }),
      { params: { id: String(created.ticket.id) } },
    );
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.ok).toBe(true);
    expect(getBody.detail.requesterName).toBe("Budi Peminta");
    expect(getBody.detail.requesterContact).toBe("6281234567890");

    // 3. Operator updates status `baru -> diproses` with public progress note & self-assignment
    const patch1 = await invokeRouteHandler<
      {
        ok: boolean;
        detail: { status: string; assignedName: string | null };
      },
      { id: string }
    >(
      patchAdminTicketById,
      createNextRequest(`/api/admin/tickets/${created.ticket.id}`, {
        method: "PATCH",
        body: {
          status: "diproses",
          assignToSelf: true,
          note: "Draft surat sedang ditinjau sekretaris.",
          isPublicNote: true,
        },
      }),
      { params: { id: String(created.ticket.id) } },
    );
    expect(patch1.status).toBe(200);
    const patch1Body = await patch1.json();
    expect(patch1Body.detail.status).toBe("diproses");
    expect(patch1Body.detail.assignedName).toBe("Operator Uji E-BIO");

    // 4. Operator completes ticket `diproses -> selesai` with private internal note
    const patch2 = await invokeRouteHandler<
      { ok: boolean; detail: { status: string } },
      { id: string }
    >(
      patchAdminTicketById,
      createNextRequest(`/api/admin/tickets/${created.ticket.id}`, {
        method: "PATCH",
        body: {
          status: "selesai",
          note: "Catatan internal operator: sudah diserahkan fisik.",
          isPublicNote: false,
        },
      }),
      { params: { id: String(created.ticket.id) } },
    );
    expect(patch2.status).toBe(200);
    expect((await patch2.json()).detail.status).toBe("selesai");

    // Verify public tracking view reflects status & public note, but NEVER leaks internal note
    const db = getDb();
    const [ticketRow] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, created.ticket.id))
      .limit(1);
    const publicView = await getPublicTicketByTrackingCode(
      formatPublicTrackingCode(ticketRow!.code, ticketRow!.publicToken),
    );
    expect(publicView?.status).toBe("selesai");
    const publicNotes = (publicView?.events ?? []).map((e) => e.note ?? "").join("\n");
    expect(publicNotes).toContain("Draft surat sedang ditinjau sekretaris.");
    expect(publicNotes).not.toContain("Catatan internal operator");

    // 5. Operator is STILL forbidden (403) from rotating public_token
    const rotateRes = await invokeRouteHandler(
      postRotateToken,
      createNextRequest(`/api/admin/tickets/${created.ticket.id}/rotate-token`, { method: "POST" }),
      { params: { id: String(created.ticket.id) } },
    );
    expect(rotateRes.status).toBe(403);
  });

  it("allows operator to open return proof signed URL and confirm inventory loan return", async () => {
    const db = getDb();
    const [item] = await db
      .insert(inventoryItems)
      .values({
        name: "Kamera Sony A6400",
        category: "Elektronik",
        stockTotal: 2,
        condition: "baik",
        active: true,
      })
      .returning();

    const loan1Outcome = await createInventoryLoan({
      department: "MEDFO",
      purpose: "Dokumentasi Seminar",
      borrowDate: getFutureDateIso(1),
      dueDate: getFutureDateIso(2),
      borrowerName: "Rina Peminjam",
      borrowerContact: "081234569901",
      items: [{ itemId: item!.id, qty: 1 }],
      origin: "https://portal.ebio.test",
    });
    expect(loan1Outcome.ok).toBe(true);
    if (!loan1Outcome.ok) return;

    // Attach a private return proof photo to loan 1
    const proofPath = "proofs/d11-operator-proof.jpg";
    testFetchMocks.storage.putFile(PROOFS_BUCKET, proofPath);
    await db
      .update(loans)
      .set({ status: "returned", returnPhotoPath: proofPath })
      .where(eq(loans.id, loan1Outcome.result.loanId));

    // Create a second active loan so operator can mark it returned via PATCH /api/admin/inventory/loans/[id]
    const loan2Outcome = await createInventoryLoan({
      department: "PSDM",
      purpose: "Dokumentasi Pelatihan",
      borrowDate: getFutureDateIso(1),
      dueDate: getFutureDateIso(3),
      borrowerName: "Dika Peminjam",
      borrowerContact: "081234569902",
      items: [{ itemId: item!.id, qty: 1 }],
      origin: "https://portal.ebio.test",
    });
    expect(loan2Outcome.ok).toBe(true);
    if (!loan2Outcome.ok) return;

    asOperator();

    // 1. Operator fetches signed URL for private return proof photo -> 200 + Cache-Control: no-store
    const proofRes = await invokeRouteHandler<
      {
        ok: boolean;
        signedUrl: string;
        expiresInSeconds: number;
      },
      { id: string }
    >(
      getLoanProof,
      createNextRequest(`/api/admin/inventory/loans/${loan1Outcome.result.loanId}/proof`, {
        method: "GET",
      }),
      { params: { id: String(loan1Outcome.result.loanId) } },
    );
    expect(proofRes.status).toBe(200);
    expect(proofRes.headers.get("cache-control")).toContain("no-store");
    const proofBody = await proofRes.json();
    expect(proofBody.ok).toBe(true);
    expect(proofBody.signedUrl).toContain("d11-operator-proof.jpg");

    // 2. Operator marks loan 2 returned via PATCH /api/admin/inventory/loans/[id] -> 200 & synced ticket status
    const markRes = await invokeRouteHandler<{ ok: boolean; status: string }, { id: string }>(
      patchAdminLoan,
      createNextRequest(`/api/admin/inventory/loans/${loan2Outcome.result.loanId}`, {
        method: "PATCH",
        body: { action: "mark_returned", note: "Barang dicek lengkap oleh operator" },
      }),
      { params: { id: String(loan2Outcome.result.loanId) } },
    );
    expect(markRes.status).toBe(200);

    const [updatedTicket] = await db
      .select()
      .from(tickets)
      .where(eq(tickets.id, loan2Outcome.result.ticket.id))
      .limit(1);
    expect(updatedTicket?.status).toBe("selesai");
  });
});
