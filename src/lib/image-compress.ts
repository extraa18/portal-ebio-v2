"use client";

export const ACCEPTED_IMAGE_FILE_INPUT =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif";

/** Browser ceiling matching `inventory-catalog` bucket limit (2 MB). */
export const BROWSER_CATALOG_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
/** Browser ceiling matching `inventory-proofs` bucket limit (3 MB). */
export const BROWSER_PROOFS_MAX_IMAGE_BYTES = 3 * 1024 * 1024;

export type ImageCompressionErrorCode =
  "HEIC_CONVERSION_FAILED" | "OUTPUT_TOO_LARGE" | "UNREADABLE_IMAGE";

export class ImageCompressionError extends Error {
  readonly code: ImageCompressionErrorCode;

  constructor(code: ImageCompressionErrorCode, message: string) {
    super(message);
    this.name = "ImageCompressionError";
    this.code = code;
  }
}

const HEIC_CONVERSION_FAILED_MESSAGE =
  "Foto HEIC/HEIF dari iPhone gagal dikonversi di browser (format tidak didukung atau memori perangkat terbatas). Pilih foto berformat JPEG/JPG, ubah pengaturan Kamera iPhone ke Paling Kompatibel, atau ambil foto ulang.";

function formatMbLabel(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return Number.isInteger(mb) ? `${mb} MB` : `${mb.toFixed(1)} MB`;
}

function assertWithinMaxOutputBytes(file: File, maxOutputBytes: number): File {
  if (file.size > maxOutputBytes) {
    throw new ImageCompressionError(
      "OUTPUT_TOO_LARGE",
      `Ukuran foto setelah konversi masih melebihi batas maksimal ${formatMbLabel(maxOutputBytes)}. Pilih foto dengan resolusi lebih kecil atau ambil foto ulang.`,
    );
  }
  return file;
}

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

/**
 * Lazily imports `heic2any` ONLY when an iPhone HEIC/HEIF file actually needs client-side
 * decoding (never bundled into initial page chunks or loaded for JPEG/PNG/WebP uploads).
 */
async function defaultHeicToJpegBlob(blob: Blob): Promise<Blob> {
  const mod = await import("heic2any");
  const heic2any = mod.default;
  const converted = await heic2any({
    blob,
    toType: "image/jpeg",
    quality: 0.85,
  });
  const first = Array.isArray(converted) ? converted[0] : converted;
  if (!(first instanceof Blob) || first.size <= 0) {
    throw new ImageCompressionError("HEIC_CONVERSION_FAILED", HEIC_CONVERSION_FAILED_MESSAGE);
  }
  return first;
}

async function runHeicConverterSafely(blob: Blob, converter: HeicConverterFn): Promise<Blob> {
  try {
    const converted = await converter(blob);
    if (!(converted instanceof Blob) || converted.size <= 0) {
      throw new ImageCompressionError("HEIC_CONVERSION_FAILED", HEIC_CONVERSION_FAILED_MESSAGE);
    }
    return converted;
  } catch (err) {
    if (err instanceof ImageCompressionError) throw err;
    throw new ImageCompressionError("HEIC_CONVERSION_FAILED", HEIC_CONVERSION_FAILED_MESSAGE);
  }
}

async function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () =>
        reject(
          new ImageCompressionError(
            "UNREADABLE_IMAGE",
            "Gagal membaca file gambar. Pilih foto berformat JPEG, PNG, atau WebP yang valid.",
          ),
        );
      el.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function encodeCanvasToJpeg(
  img: HTMLImageElement,
  maxDim: number,
  targetBytes: number,
  qualities: readonly number[],
): Promise<Blob | null> {
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Paint white background for PNG transparency before JPEG encoding
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let bestBlob: Blob | null = null;
  for (const quality of qualities) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), "image/jpeg", quality),
    );
    if (!blob) continue;
    bestBlob = blob;
    if (blob.size <= targetBytes) break;
  }
  return bestBlob;
}

/**
 * Compresses and resizes an image file in the browser using HTML Canvas so mobile camera
 * photos (3–12 MB, including iPhone HEIC/HEIF) are shrunk to ~150–400 KB JPEG before upload.
 * If native `<img>` decoding fails on a `.heic`/`.heif` file (non-Safari / Files app), lazily
 * loads `heic2any` to convert HEIC -> JPEG before resizing on Canvas and validates output size (NEW-06).
 */
export async function compressImageInBrowser(
  file: File,
  options?: {
    maxDimension?: number;
    targetBytes?: number;
    maxOutputBytes?: number;
    heicConverter?: HeicConverterFn;
  },
): Promise<File> {
  const maxDim = options?.maxDimension ?? 1440;
  const targetBytes = options?.targetBytes ?? 550 * 1024;
  const maxOutputBytes = options?.maxOutputBytes ?? BROWSER_PROOFS_MAX_IMAGE_BYTES;
  const baseName = file.name.replace(/\.[^.]+$/, "") || "bukti-foto";

  // Fallback gracefully if Canvas/Image APIs are unavailable (e.g. non-DOM test environment)
  if (typeof window === "undefined" || typeof document === "undefined") {
    if (isHeicLikeFile(file) && options?.heicConverter) {
      const converted = await runHeicConverterSafely(file, options.heicConverter);
      const outFile = new File([converted], `${baseName}.jpg`, {
        type: "image/jpeg",
        lastModified: Date.now(),
      });
      return assertWithinMaxOutputBytes(outFile, maxOutputBytes);
    }
    return assertWithinMaxOutputBytes(file, maxOutputBytes);
  }

  let img: HTMLImageElement;
  try {
    img = await loadImageFromBlob(file);
  } catch (err) {
    if (!isHeicLikeFile(file)) {
      throw err;
    }
    const converter = options?.heicConverter ?? defaultHeicToJpegBlob;
    const jpegBlob = await runHeicConverterSafely(file, converter);
    try {
      img = await loadImageFromBlob(jpegBlob);
    } catch {
      throw new ImageCompressionError("HEIC_CONVERSION_FAILED", HEIC_CONVERSION_FAILED_MESSAGE);
    }
  }

  let bestBlob = await encodeCanvasToJpeg(img, maxDim, targetBytes, [0.82, 0.72, 0.6, 0.48]);

  // Secondary downscale pass if converted/compressed JPEG still exceeds maxOutputBytes
  if (bestBlob && bestBlob.size > maxOutputBytes && maxDim > 1024) {
    bestBlob = await encodeCanvasToJpeg(img, 1024, maxOutputBytes, [0.68, 0.52]);
  }

  if (!bestBlob) {
    return assertWithinMaxOutputBytes(file, maxOutputBytes);
  }

  const outFile = new File([bestBlob], `${baseName}.jpg`, {
    type: "image/jpeg",
    lastModified: Date.now(),
  });
  return assertWithinMaxOutputBytes(outFile, maxOutputBytes);
}
