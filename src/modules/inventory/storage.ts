import crypto from "node:crypto";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const CATALOG_BUCKET = "inventory-catalog";
export const PROOFS_BUCKET = "inventory-proofs";

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

export const MAX_SERVER_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB safety ceiling (browser compresses to ~250 KB)

export function validateUploadedImageFile(
  file: File,
): { ok: true; mimeType: string; ext: string } | { ok: false; message: string } {
  const mime = file.type.toLowerCase();
  const ext = ALLOWED_IMAGE_MIME[mime];
  if (!ext) {
    return {
      ok: false,
      message: "Format foto harus JPG, PNG, atau WebP.",
    };
  }
  if (file.size <= 0) {
    return { ok: false, message: "File foto kosong. Pilih foto yang valid." };
  }
  if (file.size > MAX_SERVER_IMAGE_BYTES) {
    return {
      ok: false,
      message: "Ukuran file setelah kompresi masih di atas 5 MB. Coba ambil ulang foto.",
    };
  }
  return { ok: true, mimeType: mime === "image/jpg" ? "image/jpeg" : mime, ext };
}

export function getCatalogPhotoPublicUrl(photoPath: string | null): string | null {
  if (!photoPath) return null;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim().replace(/\/$/, "");
  if (!supabaseUrl) return null;
  return `${supabaseUrl}/storage/v1/object/public/${CATALOG_BUCKET}/${photoPath}`;
}

export async function uploadCatalogPhoto(
  file: File,
): Promise<{ ok: true; path: string; publicUrl: string | null } | { ok: false; message: string }> {
  const check = validateUploadedImageFile(file);
  if (!check.ok) return check;

  const supabase = createSupabaseAdminClient();
  const buffer = Buffer.from(await file.arrayBuffer());
  const objectPath = `items/${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${check.ext}`;

  const { error } = await supabase.storage.from(CATALOG_BUCKET).upload(objectPath, buffer, {
    contentType: check.mimeType,
    cacheControl: "31536000",
    upsert: false,
  });

  if (error) {
    console.error("[inventory/storage] Failed uploading catalog photo:", error.message);
    return { ok: false, message: "Gagal mengunggah foto katalog ke penyimpanan." };
  }

  return {
    ok: true,
    path: objectPath,
    publicUrl: getCatalogPhotoPublicUrl(objectPath),
  };
}

export async function deleteCatalogPhoto(photoPath: string | null | undefined): Promise<void> {
  if (!photoPath) return;
  try {
    const supabase = createSupabaseAdminClient();
    await supabase.storage.from(CATALOG_BUCKET).remove([photoPath]);
  } catch (err) {
    console.error("[inventory/storage] Failed removing catalog photo:", err);
  }
}

export async function uploadReturnProofPhoto(
  loanId: number,
  file: File,
): Promise<{ ok: true; path: string } | { ok: false; message: string }> {
  const check = validateUploadedImageFile(file);
  if (!check.ok) return check;

  const supabase = createSupabaseAdminClient();
  const buffer = Buffer.from(await file.arrayBuffer());
  const objectPath = `proofs/loan-${loanId}-${Date.now()}-${crypto.randomBytes(5).toString("hex")}.${check.ext}`;

  const { error } = await supabase.storage.from(PROOFS_BUCKET).upload(objectPath, buffer, {
    contentType: check.mimeType,
    cacheControl: "3600",
    upsert: false,
  });

  if (error) {
    console.error("[inventory/storage] Failed uploading return proof:", error.message);
    return { ok: false, message: "Gagal mengunggah foto bukti pengembalian. Coba lagi." };
  }

  return { ok: true, path: objectPath };
}

export async function createReturnProofSignedUrl(
  photoPath: string,
  expiresInSeconds = 900,
): Promise<string | null> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.storage
    .from(PROOFS_BUCKET)
    .createSignedUrl(photoPath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    console.error("[inventory/storage] Failed signing proof URL:", error?.message);
    return null;
  }

  return data.signedUrl;
}
