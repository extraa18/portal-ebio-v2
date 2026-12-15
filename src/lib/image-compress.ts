"use client";

export const ACCEPTED_IMAGE_FILE_INPUT =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

const ALLOWED_BROWSER_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/heic-sequence",
  "image/heif-sequence",
]);

const HEIC_EXT_RE = /\.(heic|heif)$/i;
const STANDARD_IMAGE_EXT_RE = /\.(jpe?g|png|webp|heic|heif)$/i;

export function isHeicLikeFile(file: { name?: string; type?: string }): boolean {
  const mime = (file.type ?? "").trim().toLowerCase();
  if (mime.includes("heic") || mime.includes("heif")) return true;
  return HEIC_EXT_RE.test((file.name ?? "").trim());
}

/**
 * Checks whether a picked browser File is an allowed image (JPG, PNG, WebP, or iPhone HEIC/HEIF),
 * including when browsers/Files app leave `file.type` empty for `.heic`/`.heif`.
 */
export function isAcceptedBrowserImageFile(file: { name?: string; type?: string }): boolean {
  const mime = (file.type ?? "").trim().toLowerCase();
  if (mime) {
    return ALLOWED_BROWSER_MIME.has(mime);
  }
  return STANDARD_IMAGE_EXT_RE.test((file.name ?? "").trim());
}

export type HeicConverterFn = (blob: Blob) => Promise<Blob>;

async function defaultHeicToJpegBlob(blob: Blob): Promise<Blob> {
  const mod = await import("heic2any");
  const heic2any = mod.default;
  const converted = await heic2any({
    blob,
    toType: "image/jpeg",
    quality: 0.85,
  });
  return Array.isArray(converted) ? converted[0]! : converted;
}

async function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal membaca file gambar."));
      el.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Compresses and resizes an image file in the browser using HTML Canvas so mobile camera
 * photos (3–12 MB, including iPhone HEIC/HEIF) are shrunk to ~150–400 KB JPEG before upload.
 * If native `<img>` decoding fails on a `.heic`/`.heif` file (non-Safari / Files app), lazily
 * loads `heic2any` to convert HEIC -> JPEG before resizing on Canvas (NEW-06).
 */
export async function compressImageInBrowser(
  file: File,
  options?: {
    maxDimension?: number;
    targetBytes?: number;
    heicConverter?: HeicConverterFn;
  },
): Promise<File> {
  const maxDim = options?.maxDimension ?? 1440;
  const targetBytes = options?.targetBytes ?? 550 * 1024;
  const baseName = file.name.replace(/\.[^.]+$/, "") || "bukti-foto";

  // Fallback gracefully if Canvas/Image APIs are unavailable (e.g. non-DOM environment)
  if (typeof window === "undefined" || typeof document === "undefined") {
    if (isHeicLikeFile(file) && options?.heicConverter) {
      const converted = await options.heicConverter(file);
      return new File([converted], `${baseName}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      });
    }
    return file;
  }

  let img: HTMLImageElement;
  try {
    img = await loadImageFromBlob(file);
  } catch (err) {
    if (!isHeicLikeFile(file)) {
      throw err;
    }
    const converter = options?.heicConverter ?? defaultHeicToJpegBlob;
    const jpegBlob = await converter(file);
    img = await loadImageFromBlob(jpegBlob);
  }

  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;

  // Paint white background for PNG transparency before JPEG encoding
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const qualities = [0.82, 0.72, 0.6];
  let bestBlob: Blob | null = null;

  for (const quality of qualities) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", quality),
    );
    if (!blob) continue;
    bestBlob = blob;
    if (blob.size <= targetBytes) break;
  }

  if (!bestBlob) return file;

  return new File([bestBlob], `${baseName}.jpg`, {
    type: "image/jpeg",
    lastModified: Date.now(),
  });
}
