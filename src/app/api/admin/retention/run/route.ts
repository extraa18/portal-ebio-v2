import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { runDataRetentionCleanup } from "@/modules/admin/retention";

async function parseDryRunFlag(request?: NextRequest): Promise<boolean> {
  if (!request) return false;
  const param = request.nextUrl?.searchParams.get("dryRun")?.trim().toLowerCase();
  if (param === "true" || param === "1") return true;
  if (param === "false" || param === "0") return false;
  try {
    const body = (await request.json()) as { dryRun?: unknown };
    if (typeof body?.dryRun === "boolean") return body.dryRun;
  } catch {
    // Empty or non-JSON body defaults to real execution
  }
  return false;
}

export async function POST(request?: NextRequest) {
  try {
    await requireAdminApi({ superAdminOnly: true });
  } catch (err) {
    const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
    const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
    return NextResponse.json(
      { ok: false, message: "Hanya peran Admin yang dapat menjalankan pembersihan retensi." },
      { status },
    );
  }

  const dryRun = await parseDryRunFlag(request);
  const summary = await runDataRetentionCleanup({ dryRun });
  return NextResponse.json({
    ok: true,
    dryRun,
    summary,
    message: dryRun
      ? `Simulasi retensi (tanpa ubah data): ${summary.anonymizedTickets} kontak akan dianonimkan, ${summary.anonymizedTelegramNotifications} notifikasi Telegram akan dianonimkan, ${summary.purgedTelegramNotifications} log Telegram >180 hari akan dihapus, ${summary.deletedReturnPhotos} foto bukti akan dihapus, ${summary.reconciledOrphanPhotos} objek Storage yatim terdeteksi, ${summary.rolledUpClicks} klik akan diringkas, ${summary.purgedTickets} tiket akan dihapus.`
      : `Retensi selesai: ${summary.anonymizedTickets} kontak dianonimkan, ${summary.anonymizedTelegramNotifications} notifikasi Telegram dianonimkan, ${summary.purgedTelegramNotifications} log Telegram lama dihapus, ${summary.deletedReturnPhotos} foto bukti dihapus, ${summary.reconciledOrphanPhotos} objek Storage yatim dibersihkan, ${summary.rolledUpClicks} klik diringkas, ${summary.purgedTickets} tiket kedaluwarsa dihapus.`,
  });
}
