import { describe, expect, it } from "vitest";
import {
  ACCEPTED_IMAGE_FILE_INPUT,
  compressImageInBrowser,
  isAcceptedBrowserImageFile,
  isHeicLikeFile,
} from "./image-compress";

describe("image-compress HEIC iPhone support (NEW-06)", () => {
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

  it("invokes the lazy HEIC converter fallback and emits a .jpg image/jpeg File", async () => {
    let converterCalled = false;
    const heicFile = new File([new Uint8Array([0x00, 0x00, 0x00, 0x18])], "IMG_9999.HEIC", {
      type: "",
    });
    const out = await compressImageInBrowser(heicFile, {
      heicConverter: async () => {
        converterCalled = true;
        return new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: "image/jpeg" });
      },
    });
    expect(converterCalled).toBe(true);
    expect(out.type).toBe("image/jpeg");
    expect(out.name).toBe("IMG_9999.jpg");
  });
});
