import crypto from "node:crypto";
import sharp from "sharp";
import { logSafeError } from "@/lib/safe-log";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export const CATALOG_BUCKET = "inventory-catalog";
export const PROOFS_BUCKET = "inventory-proofs";

export type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp";
export type AllowedImageExt = "jpg" | "png" | "webp";

const ALLOWED_IMAGE_MIME: Record<string, { mimeType: AllowedImageMime; ext: AllowedImageExt }> = {
  "image/jpeg": { mimeType: "image/jpeg", ext: "jpg" },
  "image/jpg": { mimeType: "image/jpeg", ext: "jpg" },
  "image/png": { mimeType: "image/png", ext: "png" },
  "image/webp": { mimeType: "image/webp", ext: "webp" },
};

/** Aligned with `inventory-catalog` bucket `file_size_limit` (2097152 bytes in src/db/rls.sql). */
export const CATALOG_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
/** Aligned with `inventory-proofs` bucket `file_size_limit` (3145728 bytes in src/db/rls.sql). */
export const PROOFS_MAX_IMAGE_BYTES = 3 * 1024 * 1024;
/** Default ceiling kept for callers without explicit bucket context (matches proofs bucket). */
export const MAX_SERVER_IMAGE_BYTES = PROOFS_MAX_IMAGE_BYTES;

function formatMaxSizeLabel(maxBytes: number): string {
  const mb = maxBytes / (1024 * 1024);
  return Number.isInteger(mb) ? `${mb} MB` : `${mb.toFixed(1)} MB`;
}

/**
 * Detects real image format from binary magic bytes (never trusts client MIME or filename).
 * Supports strictly JPEG (FF D8 FF xx), PNG (89 50 4E 47 0D 0A 1A 0A), and WebP (RIFF....WEBP).
 */
export function detectImageFormatFromBytes(
  bytes: Uint8Array,
): { mimeType: AllowedImageMime; ext: AllowedImageExt } | null {
  // JPEG: SOI (FF D8) + marker prefix (FF) + valid marker byte (C0..FE)
  if (
    bytes.length >= 4 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff &&
    bytes[3]! >= 0xc0 &&
    bytes[3] !== 0xff
  ) {
    return { mimeType: "image/jpeg", ext: "jpg" };
  }

  // PNG: 8-byte PNG signature
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mimeType: "image/png", ext: "png" };
  }

  // WebP: RIFF <4-byte size> WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mimeType: "image/webp", ext: "webp" };
  }

  return null;
}

const JPEG_METADATA_MARKERS = new Set([0xe1, 0xed, 0xfe]); // APP1 (EXIF/XMP), APP13 (IPTC), COM
const PNG_METADATA_CHUNKS = new Set(["eXIf", "tEXt", "iTXt", "zTXt"]);

/**
 * Losslessly strips EXIF/XMP/IPTC/comment metadata segments from well-formed JPEG and PNG buffers
 * without requiring native image decoding dependencies. Falls back to the original buffer if the
 * segment stream is truncated so valid minimal buffers are never corrupted.
 */
export function stripImageMetadata(buffer: Buffer, mimeType: AllowedImageMime): Buffer {
  if (mimeType === "image/jpeg") {
    if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
      return buffer;
    }

    const chunks: Buffer[] = [buffer.subarray(0, 2)];
    let offset = 2;

    while (offset < buffer.length) {
      if (buffer[offset] !== 0xff) {
        return buffer;
      }
      while (offset < buffer.length && buffer[offset] === 0xff) {
        offset += 1;
      }
      if (offset >= buffer.length) {
        return buffer;
      }

      const marker = buffer[offset]!;
      offset += 1;

      // Start of Scan (SOS) or End of Image (EOI): copy remaining entropy-coded data verbatim
      if (marker === 0xda || marker === 0xd9) {
        chunks.push(Buffer.from([0xff, marker]), buffer.subarray(offset));
        return Buffer.concat(chunks);
      }

      // Standalone markers without length field (TEM, RST0..RST7, SOI)
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        chunks.push(Buffer.from([0xff, marker]));
        continue;
      }

      if (offset + 2 > buffer.length) {
        return buffer;
      }
      const segLen = buffer.readUInt16BE(offset);
      if (segLen < 2 || offset + segLen > buffer.length) {
        return buffer;
      }

      if (!JPEG_METADATA_MARKERS.has(marker)) {
        chunks.push(Buffer.from([0xff, marker]), buffer.subarray(offset, offset + segLen));
      }
      offset += segLen;
    }

    return Buffer.concat(chunks);
  }

  if (mimeType === "image/png") {
    if (buffer.length < 8) return buffer;
    const chunks: Buffer[] = [buffer.subarray(0, 8)];
    let offset = 8;

    while (offset + 12 <= buffer.length) {
      const dataLen = buffer.readUInt32BE(offset);
      const chunkType = buffer.toString("ascii", offset + 4, offset + 8);
      const totalLen = 12 + dataLen;
      if (offset + totalLen > buffer.length) {
        return buffer;
      }

      if (!PNG_METADATA_CHUNKS.has(chunkType)) {
        chunks.push(buffer.subarray(offset, offset + totalLen));
      }
      offset += totalLen;

      if (chunkType === "IEND") {
        return Buffer.concat(chunks);
      }
    }

    return buffer;
  }

  return buffer;
}

export function validateUploadedImageFile(
  file: File,
  maxBytes = MAX_SERVER_IMAGE_BYTES,
): { ok: true; mimeType: AllowedImageMime; ext: AllowedImageExt } | { ok: false; message: string } {
  if (file.size <= 0) {
    return { ok: false, message: "File foto kosong. Pilih foto yang valid." };
  }
  if (file.size > maxBytes) {
    return {
      ok: false,
      message: `Ukuran file foto melebihi batas maksimal ${formatMaxSizeLabel(maxBytes)}. Kompres atau pilih foto lain.`,
    };
  }
  const mime = file.type.trim().toLowerCase();
  const matched = ALLOWED_IMAGE_MIME[mime];
  if (!matched) {
    return {
      ok: false,
      message: "Format foto harus JPG, PNG, atau WebP.",
    };
  }
  return { ok: true, mimeType: matched.mimeType, ext: matched.ext };
}

const MAX_SERVER_IMAGE_DIMENSION = 1600;
/**
 * Maximum input pixel budget before decoding (`25_000_000` = 25 MP, e.g. 5000x5000).
 * Caps uncompressed RGBA decode memory around ~100 MB (safely within Vercel 1024 MB serverless RAM)
 * while accepting normal smartphone photos and rejecting decompression/pixel bombs before decode.
 */
export const MAX_SERVER_INPUT_PIXELS = 25_000_000;

/**
 * Detects animated PNG (APNG) files by checking for an `acTL` chunk prior to `IDAT`.
 */
function hasApngAnimationControlChunk(buf: Buffer): boolean {
  if (buf.byteLength < 33) return false;
  let offset = 8; // Skip 8-byte PNG signature
  while (offset + 12 <= buf.byteLength) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString("ascii");
    if (type === "acTL") return true;
    if (type === "IDAT" || type === "IEND") return false;
    const next = offset + 12 + length;
    if (next <= offset || next > buf.byteLength) return false;
    offset = next;
  }
  return false;
}

/**
 * Decodes pixels strictly with `sharp` (`failOn: "error"`), enforces `limitInputPixels` (25 MP)
 * before decoding, explicitly rejects animated WebP & multi-frame images (APNG / `pages > 1`),
 * auto-orients pixels per EXIF via `.rotate()`, bounds dimensions to 1600px, and re-encodes fresh
 * pixels without any EXIF/XMP/GPS/IPTC metadata across JPEG, PNG, and WebP (NEW-06).
 */
async function reencodeAndStripImage(
  rawBuffer: Buffer,
  detected: { mimeType: AllowedImageMime; ext: AllowedImageExt },
  maxBytes: number,
): Promise<{ ok: true; buffer: Buffer } | { ok: false; message: string }> {
  // Reject APNG multi-frame PNGs before decoding
  if (detected.mimeType === "image/png" && hasApngAnimationControlChunk(rawBuffer)) {
    return {
      ok: false,
      message:
        "Gambar animasi atau multi-frame tidak didukung. Unggah foto diam (JPG, PNG, atau WebP tunggal).",
    };
  }

  try {
    const pipeline = sharp(rawBuffer, {
      failOn: "error",
      limitInputPixels: MAX_SERVER_INPUT_PIXELS,
      animated: false,
    });
    const metadata = await pipeline.metadata();
    const expectedSharpFormat =
      detected.mimeType === "image/jpeg"
        ? "jpeg"
        : detected.mimeType === "image/png"
          ? "png"
          : "webp";

    if (
      metadata.format !== expectedSharpFormat ||
      !metadata.width ||
      !metadata.height ||
      metadata.width <= 0 ||
      metadata.height <= 0
    ) {
      return {
        ok: false,
        message: "Isi file tidak dikenali sebagai gambar JPG, PNG, atau WebP yang valid.",
      };
    }

    if (metadata.width * metadata.height > MAX_SERVER_INPUT_PIXELS) {
      return {
        ok: false,
        message:
          "Resolusi gambar terlalu besar (melebihi batas 25 megapiksel). Kompres atau pilih foto lain.",
      };
    }

    if ((metadata.pages ?? 1) > 1) {
      return {
        ok: false,
        message:
          "Gambar animasi atau multi-frame tidak didukung. Unggah foto diam (JPG, PNG, atau WebP tunggal).",
      };
    }

    const base = sharp(rawBuffer, {
      failOn: "error",
      limitInputPixels: MAX_SERVER_INPUT_PIXELS,
      animated: false,
    })
      // Apply EXIF orientation physically to pixels BEFORE stripping metadata
      .rotate()
      .resize({
        width: MAX_SERVER_IMAGE_DIMENSION,
        height: MAX_SERVER_IMAGE_DIMENSION,
        fit: "inside",
        withoutEnlargement: true,
      });

    let encoded: Buffer;
    if (detected.mimeType === "image/jpeg") {
      encoded = await base.jpeg({ quality: 84, mozjpeg: true }).toBuffer();
    } else if (detected.mimeType === "image/png") {
      encoded = await base.png({ compressionLevel: 9 }).toBuffer();
    } else {
      encoded = await base.webp({ quality: 84 }).toBuffer();
    }

    if (encoded.byteLength <= 0) {
      return {
        ok: false,
        message: "Isi file tidak dikenali sebagai gambar JPG, PNG, atau WebP yang valid.",
      };
    }
    if (encoded.byteLength > maxBytes) {
      return {
        ok: false,
        message: `Ukuran file foto melebihi batas maksimal ${formatMaxSizeLabel(maxBytes)}. Kompres atau pilih foto lain.`,
      };
    }

    return { ok: true, buffer: encoded };
  } catch (err) {
    if (err instanceof Error && /pixel limit/i.test(err.message)) {
      return {
        ok: false,
        message:
          "Resolusi gambar terlalu besar (melebihi batas 25 megapiksel). Kompres atau pilih foto lain.",
      };
    }
    return {
      ok: false,
      message: "Isi file gambar rusak atau tidak valid. Unggah foto JPG, PNG, atau WebP asli.",
    };
  }
}

export async function validateUploadedImageBytes(
  file: File,
  maxBytes: number,
): Promise<
  | { ok: true; buffer: Buffer; mimeType: AllowedImageMime; ext: AllowedImageExt }
  | { ok: false; message: string }
> {
  // Fast pre-check before reading file into memory
  if (file.size <= 0) {
    return { ok: false, message: "File foto kosong. Pilih foto yang valid." };
  }
  if (file.size > maxBytes) {
    return {
      ok: false,
      message: `Ukuran file foto melebihi batas maksimal ${formatMaxSizeLabel(maxBytes)}. Kompres atau pilih foto lain.`,
    };
  }

  const declaredMime = file.type.trim().toLowerCase();
  if (declaredMime && !ALLOWED_IMAGE_MIME[declaredMime]) {
    return {
      ok: false,
      message: "Format foto harus JPG, PNG, atau WebP.",
    };
  }

  const rawBuffer = Buffer.from(await file.arrayBuffer());
  if (rawBuffer.byteLength <= 0) {
    return { ok: false, message: "File foto kosong. Pilih foto yang valid." };
  }
  if (rawBuffer.byteLength > maxBytes) {
    return {
      ok: false,
      message: `Ukuran file foto melebihi batas maksimal ${formatMaxSizeLabel(maxBytes)}. Kompres atau pilih foto lain.`,
    };
  }

  const detected = detectImageFormatFromBytes(rawBuffer);
  if (!detected) {
    return {
      ok: false,
      message: "Isi file tidak dikenali sebagai gambar JPG, PNG, atau WebP yang valid.",
    };
  }

  const reencoded = await reencodeAndStripImage(rawBuffer, detected, maxBytes);
  if (!reencoded.ok) {
    return reencoded;
  }

  return {
    ok: true,
    buffer: reencoded.buffer,
    mimeType: detected.mimeType,
    ext: detected.ext,
  };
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
  const check = await validateUploadedImageBytes(file, CATALOG_MAX_IMAGE_BYTES);
  if (!check.ok) return check;

  const supabase = createSupabaseAdminClient();
  const objectPath = `items/${Date.now()}-${crypto.randomBytes(6).toString("hex")}.${check.ext}`;

  const { error } = await supabase.storage.from(CATALOG_BUCKET).upload(objectPath, check.buffer, {
    contentType: check.mimeType,
    cacheControl: "31536000",
    upsert: false,
  });

  if (error) {
    logSafeError("[inventory/storage] Failed uploading catalog photo:", error);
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
    logSafeError("[inventory/storage] Failed removing catalog photo:", err);
  }
}

export async function uploadValidatedReturnProofBuffer(
  loanId: number,
  validated: { buffer: Buffer; mimeType: AllowedImageMime; ext: AllowedImageExt },
): Promise<{ ok: true; path: string } | { ok: false; message: string }> {
  const supabase = createSupabaseAdminClient();
  const objectPath = `proofs/loan-${loanId}-${Date.now()}-${crypto.randomBytes(5).toString("hex")}.${validated.ext}`;

  const { error } = await supabase.storage
    .from(PROOFS_BUCKET)
    .upload(objectPath, validated.buffer, {
      contentType: validated.mimeType,
      cacheControl: "3600",
      upsert: false,
    });

  if (error) {
    logSafeError("[inventory/storage] Failed uploading return proof:", error);
    return { ok: false, message: "Gagal mengunggah foto bukti pengembalian. Coba lagi." };
  }

  return { ok: true, path: objectPath };
}

export async function uploadReturnProofPhoto(
  loanId: number,
  file: File,
): Promise<{ ok: true; path: string } | { ok: false; message: string }> {
  const check = await validateUploadedImageBytes(file, PROOFS_MAX_IMAGE_BYTES);
  if (!check.ok) return check;
  return uploadValidatedReturnProofBuffer(loanId, check);
}

export async function deleteReturnProofPhoto(photoPath: string | null | undefined): Promise<void> {
  if (!photoPath) return;
  try {
    const supabase = createSupabaseAdminClient();
    await supabase.storage.from(PROOFS_BUCKET).remove([photoPath]);
  } catch (err) {
    logSafeError("[inventory/storage] Failed removing return proof photo:", err);
  }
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
    logSafeError("[inventory/storage] Failed signing proof URL:", error ?? "empty signedUrl");
    return null;
  }

  return data.signedUrl;
}
