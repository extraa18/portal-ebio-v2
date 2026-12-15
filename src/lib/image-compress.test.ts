import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import * as compressMod from "./image-compress";
import {
  ACCEPTED_IMAGE_FILE_INPUT,
  compressImageInBrowser,
  isAcceptedBrowserImageFile,
  isHeicLikeFile,
} from "./image-compress";

describe("image-compress HEIC iPhone support, lazy loading, OOM errors & size cap (NEW-06)", () => {
  it("accepts JPG, PNG, WebP, and iPhone HEIC/HEIF including empty browser MIME types", () => {
    expect(ACCEPTED_IMAGE_FILE_INPUT).toContain("image/heic");
    expect(ACCEPTED_IMAGE_FILE_INPUT).toContain(".heic");

    expect(isAcceptedBrowserImageFile({ name: "photo.jpg", type: "image/jpeg" })).toBe(true);
    expect(isAcceptedBrowserImageFile({ name: "IMG_1234.HEIC", type: "image/heic" })).toBe(true);
    expect(isAcceptedBrowserImageFile({ name: "IMG_1234.HEIC", type: "" })).toBe(true);
    expect(isAcceptedBrowserImageFile({ name: "IMG_5678.heif", type: "" })).toBe(true);
    expect(isHeicLikeFile({ name: "IMG_1234.HEIC", type: "" })).toBe(true);

    expect(isAcceptedBrowserImageFile({ name: "evil.svg", type: "image/svg+xml" })).toBe(false);
    expect(isAcceptedBrowserImageFile({ name: "doc.pdf", type: "application/pdf" })).toBe(false);
    expect(isAcceptedBrowserImageFile({ name: "payload.exe", type: "" })).toBe(false);
  });

  it("lazy-loads heic2any ONLY for HEIC files (zero static import; never called for JPEG/PNG/WebP)", async () => {
    const src = fs.readFileSync(path.resolve(process.cwd(), "src/lib/image-compress.ts"), "utf8");
    // Must NEVER statically import heic2any at module top level
    expect(src).not.toMatch(/^\s*import\s+.*["']heic2any["']/m);
    // Must dynamically import heic2any inside converter function
    expect(src).toMatch(/import\(\s*["']heic2any["']\s*\)/);

    let converterCalled = false;
    const jpegFile = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], "normal.jpg", {
      type: "image/jpeg",
    });
    const out = await compressImageInBrowser(jpegFile, {
      heicConverter: async () => {
        converterCalled = true;
        return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" });
      },
    });
    expect(converterCalled).toBe(false);
    expect(out.name).toBe("normal.jpg");
  });

  it("invokes the lazy HEIC converter fallback and emits a .jpg image/jpeg File", async () => {
    let converterCalled = false;
    const heicFile = new File([new Uint8Array([0x00, 0x00, 0x00, 0x18])], "IMG_9999.HEIC", {
      type: "",
    });
    const out = await compressImageInBrowser(heicFile, {
      maxOutputBytes: 3 * 1024 * 1024,
      heicConverter: async () => {
        converterCalled = true;
        return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" });
      },
    });
    expect(converterCalled).toBe(true);
    expect(out.type).toBe("image/jpeg");
    expect(out.name).toBe("IMG_9999.jpg");
  });

  it("throws a clear Indonesian ImageCompressionError with guidance when HEIC conversion fails or runs out of memory", async () => {
    const heicFile = new File([new Uint8Array([0x00, 0x00, 0x00, 0x18])], "IMG_OOM.HEIC", {
      type: "image/heic",
    });

    const ErrorClass = (compressMod as { ImageCompressionError?: unknown }).ImageCompressionError;
    expect(ErrorClass, "ImageCompressionError must be exported").toBeDefined();

    await expect(
      compressImageInBrowser(heicFile, {
        heicConverter: async () => {
          throw new RangeError("WebAssembly memory out of bounds / OOM");
        },
      }),
    ).rejects.toThrow(/HEIC.*JPEG|foto ulang/i);
  });

  it("enforces maxOutputBytes after HEIC conversion and rejects oversized output with clear Indonesian guidance", async () => {
    const heicFile = new File([new Uint8Array([0x00, 0x00, 0x00, 0x18])], "IMG_HUGE.HEIC", {
      type: "image/heic",
    });
    const oversizedBlob = new Blob([new Uint8Array(2 * 1024 * 1024 + 512)], {
      type: "image/jpeg",
    });

    await expect(
      compressImageInBrowser(heicFile, {
        maxOutputBytes: 2 * 1024 * 1024,
        heicConverter: async () => oversizedBlob,
      }),
    ).rejects.toThrow(/melebihi batas|2 MB/i);
  });

  it("configures serverExternalPackages: ['sharp'] in next.config.ts and locks exact sharp & heic2any versions in package.json and package-lock.json", () => {
    const root = process.cwd();
    const nextConfigSrc = fs.readFileSync(path.join(root, "next.config.ts"), "utf8");
    expect(nextConfigSrc).toMatch(/serverExternalPackages\s*:\s*\[[^\]]*["']sharp["']/);

    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as {
      dependencies: Record<string, string>;
    };
    const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8")) as {
      packages: Record<string, { version?: string }>;
    };

    expect(pkg.dependencies.sharp).toBe("0.35.6");
    expect(pkg.dependencies.heic2any).toBe("0.0.4");
    expect(lock.packages["node_modules/sharp"]?.version).toBe("0.35.6");
    expect(lock.packages["node_modules/heic2any"]?.version).toBe("0.0.4");
  });
});
