"use client";

/**
 * Compresses and resizes an image file in the browser using HTML Canvas so mobile camera
 * photos (3–12 MB) are shrunk to ~150–400 KB JPEG before upload — eliminating file-size rejections.
 */
export async function compressImageInBrowser(
  file: File,
  options?: { maxDimension?: number; targetBytes?: number },
): Promise<File> {
  const maxDim = options?.maxDimension ?? 1440;
  const targetBytes = options?.targetBytes ?? 550 * 1024;

  // Fallback gracefully if Canvas/Image APIs are unavailable
  if (typeof window === "undefined" || typeof document === "undefined") {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Gagal membaca file gambar."));
      el.src = objectUrl;
    });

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

    const baseName = file.name.replace(/\.[^.]+$/, "") || "bukti-foto";
    return new File([bestBlob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
