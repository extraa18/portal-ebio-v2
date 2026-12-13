import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { createInventoryItem, listCatalogWithAvailability } from "@/modules/inventory/service";
import { uploadCatalogPhoto } from "@/modules/inventory/storage";
import { createInventoryItemSchema } from "@/modules/inventory/types";

function authError(err: unknown) {
  const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
  const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
  return NextResponse.json(
    { ok: false, message: "Sesi admin tidak valid. Silakan masuk ulang." },
    { status },
  );
}

export async function GET() {
  try {
    await requireAdminApi();
  } catch (err) {
    return authError(err);
  }

  const items = await listCatalogWithAvailability({ includeInactive: true });
  return NextResponse.json({ ok: true, items });
}

export async function POST(request: NextRequest) {
  try {
    await requireAdminApi();
  } catch (err) {
    return authError(err);
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { ok: false, message: "Format data barang tidak valid." },
      { status: 400 },
    );
  }

  const parsed = createInventoryItemSchema.safeParse({
    name: String(formData.get("name") ?? ""),
    category: String(formData.get("category") ?? ""),
    description: String(formData.get("description") ?? ""),
    storageLocation: String(formData.get("storageLocation") ?? ""),
    stockTotal: Number(formData.get("stockTotal") ?? 1),
    condition: String(formData.get("condition") ?? "baik"),
    active: formData.get("active") !== "false",
  });

  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json(
      { ok: false, message: first?.message ?? "Periksa kembali data barang." },
      { status: 400 },
    );
  }

  let photoPath: string | null = null;
  const photo = formData.get("photo");
  if (photo instanceof File && (photo.size > 0 || photo.name.trim().length > 0)) {
    const uploaded = await uploadCatalogPhoto(photo);
    if (!uploaded.ok) {
      return NextResponse.json({ ok: false, message: uploaded.message }, { status: 400 });
    }
    photoPath = uploaded.path;
  }

  const item = await createInventoryItem({ ...parsed.data, photoPath });
  return NextResponse.json(
    { ok: true, item, message: `Barang "${item.name}" ditambahkan ke katalog.` },
    { status: 201 },
  );
}
