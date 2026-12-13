import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { getInventoryPolicy, saveInventoryPolicy } from "@/modules/inventory/service";
import { inventoryPolicySchema } from "@/modules/inventory/types";

export async function GET() {
  try {
    await requireAdminApi();
  } catch (err) {
    const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
    const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
    return NextResponse.json({ ok: false, message: "Sesi admin tidak valid." }, { status });
  }

  const policy = await getInventoryPolicy();
  return NextResponse.json({ ok: true, policy });
}

export async function PUT(request: NextRequest) {
  let adminId: number;
  try {
    const { admin } = await requireAdminApi({ superAdminOnly: true });
    adminId = admin.id;
  } catch (err) {
    const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
    if (code === "AUTH_SUPER_ADMIN_REQUIRED") {
      return NextResponse.json(
        { ok: false, message: "Hanya peran Admin yang dapat mengubah kebijakan inventaris." },
        { status: 403 },
      );
    }
    const status = code === "AUTH_FORBIDDEN" ? 403 : 401;
    return NextResponse.json({ ok: false, message: "Sesi admin tidak valid." }, { status });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Format JSON tidak valid." }, { status: 400 });
  }

  const parsed = inventoryPolicySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message ?? "Pengaturan tidak valid." },
      { status: 400 },
    );
  }

  await saveInventoryPolicy(parsed.data, adminId);
  return NextResponse.json({
    ok: true,
    policy: parsed.data,
    message: "Kebijakan peminjaman inventaris berhasil disimpan.",
  });
}
