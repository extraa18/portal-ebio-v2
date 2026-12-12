import { NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { runDataRetentionCleanup } from "@/modules/admin/retention";

export async function POST() {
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

  const summary = await runDataRetentionCleanup();
  return NextResponse.json({
    ok: true,
    summary,
    message: `Retensi selesai: ${summary.anonymizedTickets} tiket dianonimkan, ${summary.deletedReturnPhotos} foto bukti dihapus, ${summary.rolledUpClicks} klik diringkas, ${summary.purgedTickets} tiket kedaluwarsa dihapus.`,
  });
}
