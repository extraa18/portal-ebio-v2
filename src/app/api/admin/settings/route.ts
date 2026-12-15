import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { logSafeError } from "@/lib/safe-log";
import { getLastRetentionReport, isEnvRetentionDryRunOnlyLocked } from "@/modules/admin/retention";
import {
  editablePortalSettingsSchema,
  getAllEditableSettings,
  saveAllEditableSettings,
} from "@/modules/admin/service";

function authError(err: unknown) {
  const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
  if (code === "AUTH_SUPER_ADMIN_REQUIRED") {
    return NextResponse.json(
      {
        ok: false,
        message: "Hanya pengurus dengan peran Admin yang dapat mengubah pengaturan portal.",
      },
      { status: 403 },
    );
  }
  const status = code === "AUTH_FORBIDDEN" ? 403 : 401;
  return NextResponse.json({ ok: false, message: "Sesi admin tidak valid." }, { status });
}

export async function GET() {
  try {
    await requireAdminApi({ superAdminOnly: true });
  } catch (err) {
    return authError(err);
  }

  const [settings, lastRetentionReport] = await Promise.all([
    getAllEditableSettings(),
    getLastRetentionReport(),
  ]);
  return NextResponse.json({
    ok: true,
    settings,
    lastRetentionReport,
    retentionDryRunEnvLocked: isEnvRetentionDryRunOnlyLocked(),
  });
}

export async function PUT(request: NextRequest) {
  let adminId: number;
  try {
    const { admin } = await requireAdminApi({ superAdminOnly: true });
    adminId = admin.id;
  } catch (err) {
    return authError(err);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Format pengaturan tidak valid." },
      { status: 400 },
    );
  }

  const parsed = editablePortalSettingsSchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json(
      { ok: false, message: first?.message ?? "Periksa kembali isian pengaturan." },
      { status: 400 },
    );
  }

  try {
    const saved = await saveAllEditableSettings(parsed.data, adminId);
    return NextResponse.json({
      ok: true,
      settings: saved,
      message: "Seluruh pengaturan portal berhasil disimpan dan langsung berlaku.",
    });
  } catch (err) {
    logSafeError("[PUT /api/admin/settings] Failed to save settings:", err);
    return NextResponse.json(
      {
        ok: false,
        message: "Gagal menyimpan pengaturan ke database. Coba ulangi beberapa saat lagi.",
      },
      { status: 500 },
    );
  }
}
