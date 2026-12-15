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
});
