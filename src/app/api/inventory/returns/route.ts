import { NextRequest, NextResponse } from "next/server";
import { extractClientIp, hashIp } from "@/lib/ip";
import { scheduleGlobalQuotaAlertIfNeeded } from "@/lib/quota-alert";
import { checkGlobalHourlyQuota, checkRateLimit, getRateLimitStatus } from "@/lib/rate-limit";
import { logSafeError } from "@/lib/safe-log";
import { isServerConfigError } from "@/lib/secrets";
import {
  isFormDataHoneypotTriggered,
  sanitizeUserText,
  truncateSurrogateSafe,
} from "@/lib/text-sanitize";
import {
  completeInventoryReturn,
  verifyInventoryReturnEligibility,
} from "@/modules/inventory/service";
import {
  deleteReturnProofPhoto,
  PROOFS_MAX_IMAGE_BYTES,
  uploadValidatedReturnProofBuffer,
  validateUploadedImageBytes,
} from "@/modules/inventory/storage";

const TICKET_CODE_REGEX = /^INV-\d{4,}$/;
const PHONE_LAST4_REGEX = /^\d{4}$/;
const FAILED_VERIFY_TICKET_LIMIT = 5;
const FAILED_VERIFY_IP_LIMIT = 30; // Relaxed per-IP cap for campus Wi-Fi / carrier CGNAT (DEC-023)
const FAILED_VERIFY_WINDOW_SECONDS = 900; // 15-minute lockout window (D2)

export async function POST(request: NextRequest) {
  try {
    const rawIp = extractClientIp(request.headers);
    const ipHash = hashIp(rawIp);

    const rate = await checkRateLimit({
      namespace: "sop:return",
      identifier: ipHash,
      limit: 45,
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

    if (isFormDataHoneypotTriggered(formData)) {
      return NextResponse.json(
        { ok: false, message: "Permintaan tidak dapat diproses." },
        { status: 400 },
      );
    }

    // 1. Validate inputs syntactically BEFORE querying DB or uploading to Storage
    const rawTicketCode = formData.get("ticketCode");
    const ticketCode = typeof rawTicketCode === "string" ? rawTicketCode.trim().toUpperCase() : "";
    if (!TICKET_CODE_REGEX.test(ticketCode)) {
      return NextResponse.json(
        { ok: false, message: "Masukkan kode tiket peminjaman yang valid (contoh: INV-0001)." },
        { status: 400 },
      );
    }

    const rawPhoneLast4 = formData.get("phoneLast4");
    const phoneLast4 = typeof rawPhoneLast4 === "string" ? rawPhoneLast4.trim() : "";
    if (!PHONE_LAST4_REGEX.test(phoneLast4)) {
      return NextResponse.json(
        { ok: false, message: "Masukkan tepat 4 digit terakhir nomor WhatsApp peminjam." },
        { status: 400 },
      );
    }

    let loanId: number | undefined;
    const rawLoanIdEntry = formData.get("loanId");
    if (rawLoanIdEntry !== null && String(rawLoanIdEntry).trim() !== "") {
      const parsedLoanId = Number(rawLoanIdEntry);
      if (!Number.isSafeInteger(parsedLoanId) || parsedLoanId <= 0) {
        return NextResponse.json(
          { ok: false, message: "Pilih data peminjaman aktif yang akan dikembalikan." },
          { status: 400 },
        );
      }
      loanId = parsedLoanId;
    }

    const photoEntry = formData.get("photo");
    if (!(photoEntry instanceof File)) {
      return NextResponse.json(
        { ok: false, message: "Foto bukti pengembalian wajib diunggah." },
        { status: 400 },
      );
    }

    const validatedPhoto = await validateUploadedImageBytes(photoEntry, PROOFS_MAX_IMAGE_BYTES);
    if (!validatedPhoto.ok) {
      return NextResponse.json({ ok: false, message: validatedPhoto.message }, { status: 400 });
    }

    const rawNote = formData.get("returnConditionNote");
    let returnConditionNote: string | undefined;
    if (typeof rawNote === "string" && rawNote.length > 0) {
      const sanitizedNote = sanitizeUserText(rawNote, { multiline: true });
      if (!sanitizedNote.ok) {
        return NextResponse.json({ ok: false, message: sanitizedNote.message }, { status: 400 });
      }
      returnConditionNote = truncateSurrogateSafe(sanitizedNote.value, 400, "");
    }

    // 2. Enforce D2 temporary lockout: strict 5 fails/15m per ticket, 30 fails/15m per IP (CGNAT/campus Wi-Fi, DEC-023)
    const [ipLock, ticketLock] = await Promise.all([
      getRateLimitStatus({
        namespace: "sop:return:fail:ip",
        identifier: ipHash,
        limit: FAILED_VERIFY_IP_LIMIT,
        windowSeconds: FAILED_VERIFY_WINDOW_SECONDS,
      }),
      getRateLimitStatus({
        namespace: "sop:return:fail:ticket",
        identifier: ticketCode,
        limit: FAILED_VERIFY_TICKET_LIMIT,
        windowSeconds: FAILED_VERIFY_WINDOW_SECONDS,
      }),
    ]);

    if (!ipLock.allowed || !ticketLock.allowed) {
      const retryAfter = Math.max(ipLock.retryAfterSeconds, ticketLock.retryAfterSeconds, 1);
      const waitMinutes = Math.max(1, Math.ceil(retryAfter / 60));
      return NextResponse.json(
        {
          ok: false,
          message: `Pengembalian mandiri dikunci sementara selama 15 menit setelah beberapa kali verifikasi gagal (coba lagi dalam ±${waitMinutes} menit). Periksa kembali kode tiket INV dan 4 digit terakhir nomor WA peminjam, atau hubungi PJ Inventaris agar pengembalian dapat ditandai manual di Admin Panel.`,
        },
        { status: 429, headers: { "Retry-After": String(retryAfter) } },
      );
    }

    // 3. Verify loan existence, `borrowed` status, and borrower ownership (D2) BEFORE uploading
    const eligibility = await verifyInventoryReturnEligibility({
      loanId,
      ticketCode,
      phoneLast4,
    });
    if (!eligibility.ok) {
      await Promise.all([
        checkRateLimit({
          namespace: "sop:return:fail:ip",
          identifier: ipHash,
          limit: FAILED_VERIFY_IP_LIMIT,
          windowSeconds: FAILED_VERIFY_WINDOW_SECONDS,
        }),
        checkRateLimit({
          namespace: "sop:return:fail:ticket",
          identifier: ticketCode,
          limit: FAILED_VERIFY_TICKET_LIMIT,
          windowSeconds: FAILED_VERIFY_WINDOW_SECONDS,
        }),
      ]);
      return NextResponse.json(
        { ok: false, message: eligibility.message },
        { status: eligibility.status },
      );
    }

    // 4. Enforce global hourly upload quota ONLY for ownership-verified uploads (prevents unauthenticated DoS of global quota, F-16)
    const globalQuota = await checkGlobalHourlyQuota("uploads");
    scheduleGlobalQuotaAlertIfNeeded("uploads", globalQuota);
    if (!globalQuota.allowed) {
      return NextResponse.json(
        { ok: false, message: globalQuota.message },
        { status: 429, headers: { "Retry-After": String(globalQuota.retryAfterSeconds) } },
      );
    }

    // 5. Upload validated image buffer to private Storage bucket ONLY after ownership & quota checks
    const uploaded = await uploadValidatedReturnProofBuffer(eligibility.loanId, validatedPhoto);
    if (!uploaded.ok) {
      return NextResponse.json({ ok: false, message: uploaded.message }, { status: 400 });
    }

    // 4. Commit return atomically (`FOR UPDATE` + `.returning()`); delete uploaded photo if DB fails or loses race
    let outcome: Awaited<ReturnType<typeof completeInventoryReturn>>;
    try {
      outcome = await completeInventoryReturn({
        loanId: eligibility.loanId,
        ticketCode: eligibility.ticketCode,
        phoneLast4,
        returnPhotoPath: uploaded.path,
        returnConditionNote,
      });
    } catch (dbErr) {
      await deleteReturnProofPhoto(uploaded.path);
      throw dbErr;
    }

    if (!outcome.ok) {
      await deleteReturnProofPhoto(uploaded.path);
      return NextResponse.json({ ok: false, message: outcome.message }, { status: outcome.status });
    }

    return NextResponse.json({
      ok: true,
      ticketCode: outcome.ticketCode,
      loanId: outcome.loanId,
      trackingPath: outcome.trackingPath,
      message: `Pengembalian untuk tiket ${outcome.ticketCode} berhasil dicatat.`,
    });
  } catch (err) {
    if (isServerConfigError(err)) {
      return NextResponse.json(
        { ok: false, code: err.code, message: err.message },
        { status: 503, headers: { "Cache-Control": "no-store" } },
      );
    }
    logSafeError("[POST /api/inventory/returns] Unexpected error:", err);
    return NextResponse.json(
      {
        ok: false,
        message: "Terjadi kendala saat mencatat pengembalian. Coba beberapa saat lagi.",
      },
      { status: 500 },
    );
  }
}
