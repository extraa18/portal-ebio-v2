import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  CATALOG_MAX_IMAGE_BYTES,
  PROOFS_MAX_IMAGE_BYTES,
  validateUploadedImageBytes,
} from "@/modules/inventory/storage";

async function makeRealJpegWithExifAndXmp(exifSecret: string, xmpSecret: string): Promise<Buffer> {
  const base = await sharp({
    create: { width: 32, height: 24, channels: 3, background: { r: 16, g: 74, b: 123 } },
  })
    .jpeg({ quality: 85 })
    .withExif({
      IFD0: { ImageDescription: exifSecret, Make: "Apple", Model: "iPhone 15" },
    })
    .toBuffer();

  // Inject an APP1 XMP segment right after SOI (FF D8)
  const xmpPayload = Buffer.from(
    `http://ns.adobe.com/xap/1.0/\0<x:xmpmeta><rdf:Description>${xmpSecret}</rdf:Description></x:xmpmeta>`,
    "utf8",
  );
  const xmpLen = xmpPayload.length + 2;
  const xmpSeg = Buffer.concat([
    Buffer.from([0xff, 0xe1, (xmpLen >> 8) & 0xff, xmpLen & 0xff]),
    xmpPayload,
  ]);
  return Buffer.concat([base.subarray(0, 2), xmpSeg, base.subarray(2)]);
}

async function makeRealWebpWithExifAndXmp(exifSecret: string, xmpSecret: string): Promise<Buffer> {
  return sharp({
    create: { width: 32, height: 24, channels: 3, background: { r: 242, g: 193, b: 0 } },
  })
    .webp({ quality: 85 })
    .withExif({
      IFD0: { ImageDescription: exifSecret, Copyright: xmpSecret },
    })
    .toBuffer();
}

describe("NEW-06 — Server-Side sharp Re-Encode (Polyglot Rejection, JPEG/WebP EXIF/XMP/GPS Stripping) & Browser HEIC Support", () => {
  it("rejects JPEG/PNG/WebP polyglot & corrupt header files with embedded <script> payloads", async () => {
    // 1. Minimal JPEG magic header + raw <script> payload (previously accepted verbatim!)
    const jpegPolyglot = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      Buffer.from("<script>alert(1)</script>", "utf8"),
    ]);
    const resJpg = await validateUploadedImageBytes(
      new File([jpegPolyglot], "polyglot.jpg", { type: "image/jpeg" }),
      PROOFS_MAX_IMAGE_BYTES,
    );
    expect(resJpg.ok).toBe(false);

    // 2. Corrupt PNG header + script
    const pngPolyglot = Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      Buffer.from("<script>alert(2)</script>", "utf8"),
    ]);
    const resPng = await validateUploadedImageBytes(
      new File([pngPolyglot], "polyglot.png", { type: "image/png" }),
      PROOFS_MAX_IMAGE_BYTES,
    );
    expect(resPng.ok).toBe(false);

    // 3. Corrupt WebP RIFF header + script
    const webpPolyglot = Buffer.concat([
      Buffer.from("RIFF\x20\x00\x00\x00WEBP", "latin1"),
      Buffer.from("<script>alert(3)</script>", "utf8"),
    ]);
    const resWebp = await validateUploadedImageBytes(
      new File([webpPolyglot], "polyglot.webp", { type: "image/webp" }),
      PROOFS_MAX_IMAGE_BYTES,
    );
    expect(resWebp.ok).toBe(false);

    // 4. Valid JPEG with trailing HTML/script appended after EOI must NOT preserve <script> in output (rejected or stripped cleanly by re-encode)
    const validJpg = await sharp({
      create: { width: 8, height: 8, channels: 3, background: { r: 20, g: 40, b: 60 } },
    })
      .jpeg()
      .toBuffer();
    const trailingPolyglot = Buffer.concat([
      validJpg,
      Buffer.from("<html><script>alert('trailing')</script></html>", "utf8"),
    ]);
    const resTrailing = await validateUploadedImageBytes(
      new File([trailingPolyglot], "trailing.jpg", { type: "image/jpeg" }),
      PROOFS_MAX_IMAGE_BYTES,
    );
    if (resTrailing.ok) {
      expect(resTrailing.buffer.toString("latin1")).not.toContain("<script>");
    }
  });

  it("strips ALL EXIF, XMP, and GPS metadata from BOTH JPEG and WebP uploads via sharp re-encode and constrains dimensions", async () => {
    const jpgExifSecret = "GPS_CANARY_JPG_7_2756S_112_7949E";
    const jpgXmpSecret = "XMP_CANARY_JPG_SECRET";
    const rawJpg = await makeRealJpegWithExifAndXmp(jpgExifSecret, jpgXmpSecret);
    expect(rawJpg.toString("latin1")).toContain(jpgExifSecret);
    expect(rawJpg.toString("latin1")).toContain(jpgXmpSecret);

    const cleanJpg = await validateUploadedImageBytes(
      new File([new Uint8Array(rawJpg)], "camera.jpg", { type: "image/jpeg" }),
      PROOFS_MAX_IMAGE_BYTES,
    );
    expect(cleanJpg.ok).toBe(true);
    if (cleanJpg.ok) {
      expect(cleanJpg.buffer.toString("latin1")).not.toContain(jpgExifSecret);
      expect(cleanJpg.buffer.toString("latin1")).not.toContain(jpgXmpSecret);
      const meta = await sharp(cleanJpg.buffer).metadata();
      expect(meta.format).toBe("jpeg");
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
    }

    const webpExifSecret = "GPS_CANARY_WEBP_7_2756S_112_7949E";
    const webpXmpSecret = "XMP_CANARY_WEBP_SECRET";
    const rawWebp = await makeRealWebpWithExifAndXmp(webpExifSecret, webpXmpSecret);
    expect(rawWebp.toString("latin1")).toContain(webpExifSecret);

    const cleanWebp = await validateUploadedImageBytes(
      new File([new Uint8Array(rawWebp)], "camera.webp", { type: "image/webp" }),
      CATALOG_MAX_IMAGE_BYTES,
    );
    expect(cleanWebp.ok).toBe(true);
    if (cleanWebp.ok) {
      expect(cleanWebp.buffer.toString("latin1")).not.toContain(webpExifSecret);
      expect(cleanWebp.buffer.toString("latin1")).not.toContain(webpXmpSecret);
      const meta = await sharp(cleanWebp.buffer).metadata();
      expect(meta.format).toBe("webp");
      expect(meta.exif).toBeUndefined();
      expect(meta.xmp).toBeUndefined();
    }

    // Large dimension (2400x1800) must be constrained <= 1600px after server re-encode
    const hugeDim = await sharp({
      create: { width: 2400, height: 1800, channels: 3, background: { r: 80, g: 120, b: 160 } },
    })
      .jpeg({ quality: 80 })
      .toBuffer();
    const resized = await validateUploadedImageBytes(
      new File([new Uint8Array(hugeDim)], "wide.jpg", { type: "image/jpeg" }),
      PROOFS_MAX_IMAGE_BYTES,
    );
    expect(resized.ok).toBe(true);
    if (resized.ok) {
      const meta = await sharp(resized.buffer).metadata();
      expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBeLessThanOrEqual(1600);
      expect(resized.buffer.byteLength).toBeLessThanOrEqual(PROOFS_MAX_IMAGE_BYTES);
    }
  });

  it("enables iPhone HEIC uploads in browser file pickers and compression fallback", () => {
    const portalSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/inventory/inventory-portal.tsx"),
      "utf8",
    );
    const managerSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/admin/inventory-manager.tsx"),
      "utf8",
    );
    const compressSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/lib/image-compress.ts"),
      "utf8",
    );

    expect(portalSrc).toContain("ACCEPTED_IMAGE_FILE_INPUT");
    expect(portalSrc).toContain("isAcceptedBrowserImageFile");
    expect(managerSrc).toContain("ACCEPTED_IMAGE_FILE_INPUT");
    expect(managerSrc).toContain("isAcceptedBrowserImageFile");
    expect(compressSrc).toContain("image/heic");
    expect(compressSrc).toContain(".heic");
    expect(compressSrc).toContain("heic2any");
  });

  it("rejects pixel-bomb images (>25 MP despite tiny file size) BEFORE decoding pixels", async () => {
    // 6000x6000 = 36,000,000 pixels (> 25 MP cap), yet compresses to ~116 KB PNG (< 3 MB file limit!)
    const pixelBombPng = await sharp({
      create: { width: 6000, height: 6000, channels: 3, background: { r: 16, g: 74, b: 123 } },
      limitInputPixels: false,
    })
      .png({ compressionLevel: 9 })
      .toBuffer();

    expect(pixelBombPng.byteLength).toBeLessThan(PROOFS_MAX_IMAGE_BYTES);

    const result = await validateUploadedImageBytes(
      new File([new Uint8Array(pixelBombPng)], "bomb.png", { type: "image/png" }),
      PROOFS_MAX_IMAGE_BYTES,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/megapiksel|resolusi/i);
    }
  });

  it("applies EXIF orientation 6 via .rotate() so phone photos stand upright AND strips all GPS IFD3 metadata", async () => {
    // Landscape 120x60 stored with EXIF Orientation=6 (90° CW) + real GPS coordinates in IFD3
    const gpsDatum = "WGS84_PENS_GPS";
    const sidewaysPhonePhoto = await sharp({
      create: { width: 120, height: 60, channels: 3, background: { r: 20, g: 90, b: 150 } },
    })
      .withMetadata({
        orientation: 6,
        exif: {
          IFD0: { Make: "Apple", Model: "iPhone 15 Pro" },
          IFD3: {
            GPSLatitudeRef: "S",
            GPSLatitude: "7/1 16/1 32/1",
            GPSLongitudeRef: "E",
            GPSLongitude: "112/1 47/1 42/1",
            GPSMapDatum: gpsDatum,
          },
        },
      })
      .jpeg({ quality: 88 })
      .toBuffer();

    const inputMeta = await sharp(sidewaysPhonePhoto).metadata();
    expect(inputMeta.width).toBe(120);
    expect(inputMeta.height).toBe(60);
    expect(inputMeta.orientation).toBe(6);
    expect(inputMeta.exif).toBeDefined();
    expect(sidewaysPhonePhoto.toString("latin1")).toContain(gpsDatum);

    const processed = await validateUploadedImageBytes(
      new File([new Uint8Array(sidewaysPhonePhoto)], "iphone-portrait.jpg", { type: "image/jpeg" }),
      PROOFS_MAX_IMAGE_BYTES,
    );
    expect(processed.ok).toBe(true);
    if (processed.ok) {
      const outMeta = await sharp(processed.buffer).metadata();
      // Orientation 6 applied -> 120x60 becomes upright 60x120 portrait!
      expect(outMeta.width).toBe(60);
      expect(outMeta.height).toBe(120);
      expect(outMeta.orientation).toBeUndefined();
      // All EXIF & GPS metadata stripped
      expect(outMeta.exif).toBeUndefined();
      expect(outMeta.xmp).toBeUndefined();
      expect(processed.buffer.toString("latin1")).not.toContain(gpsDatum);
      expect(processed.buffer.toString("latin1")).not.toContain("iPhone 15 Pro");
    }
  });

  it("explicitly rejects animated WebP and multi-frame images before decoding", async () => {
    const f1 = await sharp({
      create: { width: 16, height: 16, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } },
    })
      .raw()
      .toBuffer();
    const f2 = await sharp({
      create: { width: 16, height: 16, channels: 4, background: { r: 0, g: 0, b: 255, alpha: 1 } },
    })
      .raw()
      .toBuffer();
    const animatedWebp = await sharp(Buffer.concat([f1, f2]), {
      raw: { width: 16, height: 32, channels: 4, pageHeight: 16 },
    })
      .webp({ loop: 0, delay: [100, 100] })
      .toBuffer();

    const meta = await sharp(animatedWebp).metadata();
    expect(meta.pages).toBe(2);

    const result = await validateUploadedImageBytes(
      new File([new Uint8Array(animatedWebp)], "anim.webp", { type: "image/webp" }),
      PROOFS_MAX_IMAGE_BYTES,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/animasi|multi-frame/i);
    }
  });
});
