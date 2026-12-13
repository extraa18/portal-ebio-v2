import { NextRequest, NextResponse } from "next/server";
import { requireAdminApi } from "@/lib/auth/admin";
import { deleteInventoryItem, updateInventoryItem } from "@/modules/inventory/service";
import { uploadCatalogPhoto } from "@/modules/inventory/storage";
import { updateInventoryItemSchema } from "@/modules/inventory/types";

function authError(err: unknown) {
  const code = err instanceof Error ? err.message : "AUTH_UNAUTHORIZED";
  const status = code === "AUTH_FORBIDDEN" || code === "AUTH_SUPER_ADMIN_REQUIRED" ? 403 : 401;
  return NextResponse.json(
    { ok: false, message: "Sesi admin tidak valid. Silakan masuk ulang." },
    { status },
  );
}

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  try {
    await requireAdminApi();
  } catch (err) {
    return authError(err);
  }

  const { id } = await context.params;
  const itemId = Number(id);
  if (!Number.isSafeInteger(itemId) || itemId <= 0) {
    return NextResponse.json({ ok: false, message: "ID barang tidak valid." }, { status: 400 });
  }

  const contentType = request.headers.get("content-type") ?? "";
  let rawFields: Record<string, unknown> = {};
  let photoPath: string | null | undefined;

  if (contentType.includes("multipart/form-data")) {
    const formData = await request.formData();
    rawFields = {
      ...(formData.has("name") ? { name: String(formData.get("name")) } : {}),
      ...(formData.has("category") ? { category: String(formData.get("category")) } : {}),
      ...(formData.has("description") ? { description: String(formData.get("description")) } : {}),
      ...(formData.has("storageLocation")
        ? { storageLocation: String(formData.get("storageLocation")) }
        : {}),
      ...(formData.has("stockTotal") ? { stockTotal: Number(formData.get("stockTotal")) } : {}),
      ...(formData.has("condition") ? { condition: String(formData.get("condition")) } : {}),
      ...(formData.has("active") ? { active: formData.get("active") === "true" } : {}),
      ...(formData.get("removePhoto") === "true" ? { removePhoto: true } : {}),
    };

    const photo = formData.get("photo");
    if (photo instanceof File && (photo.size > 0 || photo.name.trim().length > 0)) {
      const uploaded = await uploadCatalogPhoto(photo);
      if (!uploaded.ok) {
        return NextResponse.json({ ok: false, message: uploaded.message }, { status: 400 });
      }
      photoPath = uploaded.path;
    } else if (rawFields.removePhoto === true) {
      photoPath = null;
    }
  } else {
    try {
      rawFields = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ ok: false, message: "Format JSON tidak valid." }, { status: 400 });
    }
    if (rawFields.removePhoto === true) {
      photoPath = null;
    }
  }

  const parsed = updateInventoryItemSchema.safeParse(rawFields);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json(
      { ok: false, message: first?.message ?? "Periksa kembali perubahan barang." },
      { status: 400 },
    );
  }

  const updated = await updateInventoryItem(itemId, {
    ...parsed.data,
    ...(photoPath !== undefined ? { photoPath } : {}),
  });

  if (!updated) {
    return NextResponse.json({ ok: false, message: "Barang tidak ditemukan." }, { status: 404 });
  }

  return NextResponse.json({
    ok: true,
    item: updated,
    message: `Barang "${updated.name}" diperbarui.`,
  });
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
  try {
    await requireAdminApi();
  } catch (err) {
    return authError(err);
  }

  const { id } = await context.params;
  const itemId = Number(id);
  if (!Number.isSafeInteger(itemId) || itemId <= 0) {
    return NextResponse.json({ ok: false, message: "ID barang tidak valid." }, { status: 400 });
  }

  const outcome = await deleteInventoryItem(itemId);
  if (!outcome.ok) {
    return NextResponse.json({ ok: false, message: outcome.message }, { status: outcome.status });
  }

  return NextResponse.json({ ok: true, message: "Barang berhasil dihapus dari katalog." });
}
