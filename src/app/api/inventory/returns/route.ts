import { NextRequest, NextResponse } from "next/server";
import { extractClientIp, hashIp } from "@/lib/ip";
import { checkRateLimit } from "@/lib/rate-limit";
import { completeInventoryReturn } from "@/modules/inventory/service";
import { uploadReturnProofPhoto } from "@/modules/inventory/storage";

export async function POST(request: NextRequest) {
  try {
    const rawIp = extractClientIp(request.headers);
    const ipHash = hashIp(rawIp);

    const rate = await checkRateLimit({
      namespace: "sop:return",
      identifier: ipHash,
      limit: 15,
      windowSeconds: 600,
    });

    if (!rate.allowed) {
      return NextResponse.json(
        {
          ok: false,
          message: `Terlalu banyak percobaan dalam waktu singkat. Coba lagi dalam ${rate.retryAfterSeconds} detik.`,
        },
        { status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) } },
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { ok: false, message: "Format unggahan pengembalian tidak valid." },
        { status: 400 },
      );
    }

    const hp = formData.get("_hp");
    if (typeof hp === "string" && hp.trim().length > 0) {
      return NextResponse.json(
        { ok: false, message: "Permintaan tidak dapat diproses." },
        { status: 400 },
      );
    }

    const rawLoanId = Number(formData.get("loanId"));
    if (!Number.isSafeInteger(rawLoanId) || rawLoanId <= 0) {
      return NextResponse.json(
        { ok: false, message: "Pilih data peminjaman aktif yang akan dikembalikan." },
        { status: 400 },
      );
    }

    const photoEntry = formData.get("photo");
    if (!(photoEntry instanceof File)) {
      return NextResponse.json(
        { ok: false, message: "Foto bukti pengembalian wajib diunggah." },
        { status: 400 },
      );
    }

    const rawNote = formData.get("returnConditionNote");
    const returnConditionNote =
      typeof rawNote === "string" ? rawNote.trim().slice(0, 400) : undefined;

    const uploaded = await uploadReturnProofPhoto(rawLoanId, photoEntry);
    if (!uploaded.ok) {
      return NextResponse.json({ ok: false, message: uploaded.message }, { status: 400 });
    }

    const outcome = await completeInventoryReturn({
      loanId: rawLoanId,
      returnPhotoPath: uploaded.path,
      returnConditionNote,
    });

    if (!outcome.ok) {
      return NextResponse.json({ ok: false, message: outcome.message }, { status: outcome.status });
    }

    return NextResponse.json({
      ok: true,
      ticketCode: outcome.ticketCode,
      loanId: outcome.loanId,
      message: `Pengembalian untuk tiket ${outcome.ticketCode} berhasil dicatat.`,
    });
  } catch (err) {
    console.error("[POST /api/inventory/returns] Unexpected error:", err);
    return NextResponse.json(
      {
        ok: false,
        message: "Terjadi kendala saat mencatat pengembalian. Coba beberapa saat lagi.",
      },
      { status: 500 },
    );
  }
}
