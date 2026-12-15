import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import {
  createAdminAccount,
  createAdminAccountSchema,
  listAdminAccounts,
} from "@/modules/admin/service";

function authError(err: unknown) {
  const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
  if (code === "AUTH_SUPER_ADMIN_REQUIRED") {
    return NextResponse.json(
      { ok: false, message: "Hanya peran Admin yang dapat mengelola whitelist pengurus." },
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

  const admins = await listAdminAccounts();
  return NextResponse.json({ ok: true, admins });
}

export async function POST(request: NextRequest) {
  try {
    await requireAdminApi({ superAdminOnly: true });
  } catch (err) {
    return authError(err);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, message: "Format data tidak valid." }, { status: 400 });
  }

  const parsed = createAdminAccountSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, message: parsed.error.issues[0]?.message ?? "Periksa kembali data pengurus." },
      { status: 400 },
    );
  }

  const outcome = await createAdminAccount(parsed.data);
  if (!outcome.ok) {
    return NextResponse.json({ ok: false, message: outcome.message }, { status: outcome.status });
  }

  return NextResponse.json(
    {
      ok: true,
      admin: outcome.admin,
      message: `${outcome.admin.name} (${outcome.admin.email}) berhasil ditambahkan ke whitelist.`,
    },
    { status: 201 },
  );
}
