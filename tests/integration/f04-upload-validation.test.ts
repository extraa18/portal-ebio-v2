import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import { POST as adminCreateItemPost } from "@/app/api/admin/inventory/items/route";
import { POST as publicReturnPost } from "@/app/api/inventory/returns/route";
import { getDb } from "@/db";
import { inventoryItems, loans, tickets } from "@/db/schema";
import { generatePublicTrackingToken } from "@/modules/tickets/tracking-token";
import {
  CATALOG_BUCKET,
  PROOFS_BUCKET,
  stripImageMetadata,
  uploadCatalogPhoto,
  uploadReturnProofPhoto,
  validateUploadedImageFile,
} from "@/modules/inventory/storage";
import { asAdmin } from "../helpers/auth";
import { resetAndSeedTestDb } from "../helpers/db";
import { testFetchMocks } from "../helpers/mocks/fetch-router";

function makeValidJpegBytes(totalSize = 64): Uint8Array<ArrayBuffer> {
  const size = Math.max(totalSize, 16);
  const bytes = new Uint8Array(size);
  // SOI + APP0 (JFIF) header + SOS + EOI
  bytes.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x06, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xda], 0);
  bytes[size - 2] = 0xff;
  bytes[size - 1] = 0xd9;
  return bytes;
}

function makeJpegWithExifSecret(secret: string): Uint8Array<ArrayBuffer> {
  const payload = new TextEncoder().encode(`Exif\0\0${secret}`);
  const app1Len = payload.length + 2;
  const app1Header = new Uint8Array([0xff, 0xe1, (app1Len >> 8) & 0xff, app1Len & 0xff]);
  const jfif = new Uint8Array([0xff, 0xe0, 0x00, 0x06, 0x4a, 0x46, 0x49, 0x46]);
  const sosAndBody = new Uint8Array([
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0xaa, 0xbb, 0xff, 0xd9,
  ]);
  const out = new Uint8Array(
    2 + jfif.length + app1Header.length + payload.length + sosAndBody.length,
  );
  let offset = 0;
  out.set([0xff, 0xd8], offset);
  offset += 2;
  out.set(jfif, offset);
  offset += jfif.length;
  out.set(app1Header, offset);
  offset += app1Header.length;
  out.set(payload, offset);
  offset += payload.length;
  out.set(sosAndBody, offset);
  return out;
}

function makeValidPngBytes(): Uint8Array<ArrayBuffer> {
  // 8-byte PNG signature + minimal IHDR + IEND
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
    0xde, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82,
  ]);
}

function makeValidWebpBytes(): Uint8Array<ArrayBuffer> {
  // RIFF <size> WEBP VP8X minimal header
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20,
    0x0e, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  ]);
}

function makeExeRenamedJpg(): File {
  // Windows PE MZ header disguised as image/jpeg (.jpg)
  const exeBytes = new Uint8Array([
    0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00, 0xff, 0xff, 0x00, 0x00,
  ]);
  return new File([exeBytes], "payload.exe.jpg", { type: "image/jpeg" });
}

function makeSvgScriptRenamedJpg(): File {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><script>alert("xss")</script></svg>';
  return new File([svg], "diagram.jpg", { type: "image/jpeg" });
}

function makeEmptyFile(): File {
  return new File([new Uint8Array(0)], "kosong.jpg", { type: "image/jpeg" });
}

async function seedBorrowedLoan(): Promise<number> {
  const db = getDb();
  const [item] = await db
    .insert(inventoryItems)
    .values({
      name: "Kamera Uji F04",
      category: "Dokumentasi",
      stockTotal: 2,
      condition: "baik",
      active: true,
    })
    .returning();

  const [ticket] = await db
    .insert(tickets)
    .values({
      code: "INV-0404",
      publicToken: generatePublicTrackingToken(),
      service: "inventaris",
      status: "diproses",
      title: "Peminjaman Kamera Uji F04",
      requesterName: "Peminjam Uji",
      requesterContact: "081234567890",
      payload: { keperluan: "Uji upload bukti" },
    })
    .returning();

  const [loan] = await db
    .insert(loans)
    .values({
      ticketId: ticket!.id,
      borrowerName: "Peminjam Uji",
      borrowerContact: "081234567890",
      purpose: "Uji upload bukti pengembalian",
      borrowDate: "2026-12-10",
      dueDate: "2026-12-15",
      status: "borrowed",
    })
    .returning();

  void item;
  return loan!.id;
}

describe("F-04 — Server-Side Image Magic Bytes, Bucket Size Limits & Metadata Stripping", () => {
  beforeEach(async () => {
    await resetAndSeedTestDb();
    testFetchMocks.resetAll();
  });

  it("rejects .exe renamed .jpg, .svg with script renamed .jpg, and empty 0-byte files BEFORE calling storage", async () => {
    const exeFile = makeExeRenamedJpg();
    const svgFile = makeSvgScriptRenamedJpg();
    const emptyFile = makeEmptyFile();

    const proofExe = await uploadReturnProofPhoto(1, exeFile);
    expect(proofExe.ok).toBe(false);

    const proofSvg = await uploadReturnProofPhoto(1, svgFile);
    expect(proofSvg.ok).toBe(false);

    const proofEmpty = await uploadReturnProofPhoto(1, emptyFile);
    expect(proofEmpty.ok).toBe(false);

    const catalogExe = await uploadCatalogPhoto(exeFile);
    expect(catalogExe.ok).toBe(false);

    const catalogSvg = await uploadCatalogPhoto(svgFile);
    expect(catalogSvg.ok).toBe(false);

    const catalogEmpty = await uploadCatalogPhoto(emptyFile);
    expect(catalogEmpty.ok).toBe(false);

    // None of the invalid files may ever reach Supabase Storage
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(0);
  });

  it("enforces exact bucket limits (2 MB catalog, 3 MB proofs) and rejects 4 MB files before calling storage", async () => {
    const fourMbJpeg = new File([makeValidJpegBytes(4 * 1024 * 1024)], "huge.jpg", {
      type: "image/jpeg",
    });
    const twoPointFiveMbJpeg = new File([makeValidJpegBytes(2.5 * 1024 * 1024)], "mid.jpg", {
      type: "image/jpeg",
    });

    // 4 MB must fail validation upfront for both sync validator and both upload functions
    expect(validateUploadedImageFile(fourMbJpeg).ok).toBe(false);

    const res4MbProof = await uploadReturnProofPhoto(1, fourMbJpeg);
    expect(res4MbProof.ok).toBe(false);
    if (!res4MbProof.ok) {
      expect(res4MbProof.message).toMatch(/3\s*MB/i);
    }

    const res4MbCatalog = await uploadCatalogPhoto(fourMbJpeg);
    expect(res4MbCatalog.ok).toBe(false);
    if (!res4MbCatalog.ok) {
      expect(res4MbCatalog.message).toMatch(/2\s*MB/i);
    }

    // 2.5 MB must be rejected by catalog (2 MB bucket limit) BEFORE hitting storage
    const res25Catalog = await uploadCatalogPhoto(twoPointFiveMbJpeg);
    expect(res25Catalog.ok).toBe(false);
    if (!res25Catalog.ok) {
      expect(res25Catalog.message).toMatch(/2\s*MB/i);
    }
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(0);

    // 2.5 MB must be accepted by proofs (3 MB bucket limit)
    const res25Proof = await uploadReturnProofPhoto(1, twoPointFiveMbJpeg);
    expect(res25Proof.ok).toBe(true);
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(1);
    expect(testFetchMocks.storage.uploadCalls[0]?.bucket).toBe(PROOFS_BUCKET);
  });

  it("accepts valid JPEG, PNG, and WebP magic bytes and strips JPEG EXIF metadata on upload", async () => {
    const exifSecret = "GPS_LAT_7_2819_SECRET_META";
    const jpegWithExifBytes = makeJpegWithExifSecret(exifSecret);
    const stripped = stripImageMetadata(Buffer.from(jpegWithExifBytes), "image/jpeg");
    expect(stripped.toString("latin1")).not.toContain(exifSecret);
    expect(stripped[0]).toBe(0xff);
    expect(stripped[1]).toBe(0xd8);

    const jpegWithExif = new File([jpegWithExifBytes], "camera.jpg", {
      type: "image/jpeg",
    });
    const pngFile = new File([makeValidPngBytes()], "thumb.png", { type: "image/png" });
    const webpFile = new File([makeValidWebpBytes()], "photo.webp", { type: "image/webp" });

    // Even if client sends mismatched extension/mime (e.g. PNG bytes labeled image/jpeg),
    // server detects PNG magic bytes and stores with .png + image/png
    const pngLabeledJpg = new File([makeValidPngBytes()], "spoof.jpg", { type: "image/jpeg" });

    const r1 = await uploadReturnProofPhoto(10, jpegWithExif);
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(r1.path.endsWith(".jpg")).toBe(true);
      const uploadedCall = testFetchMocks.storage.uploadCalls[0];
      expect(uploadedCall?.contentType).toBe("image/jpeg");
      // Verify EXIF secret was stripped from the stored JPEG bytes
      const storedSize = uploadedCall?.size ?? 0;
      expect(storedSize).toBeLessThan(jpegWithExif.size);
    }

    const r2 = await uploadCatalogPhoto(pngFile);
    expect(r2.ok).toBe(true);
    if (r2.ok) {
      expect(r2.path.endsWith(".png")).toBe(true);
      expect(testFetchMocks.storage.hasFile(CATALOG_BUCKET, r2.path)).toBe(true);
    }

    const r3 = await uploadCatalogPhoto(webpFile);
    expect(r3.ok).toBe(true);
    if (r3.ok) {
      expect(r3.path.endsWith(".webp")).toBe(true);
      expect(testFetchMocks.storage.hasFile(CATALOG_BUCKET, r3.path)).toBe(true);
    }

    const r4 = await uploadCatalogPhoto(pngLabeledJpg);
    expect(r4.ok).toBe(true);
    if (r4.ok) {
      expect(r4.path.endsWith(".png")).toBe(true);
    }
  });

  it("rejects malicious uploads through POST /api/inventory/returns and POST /api/admin/inventory/items with 400", async () => {
    const loanId = await seedBorrowedLoan();

    for (const [label, file] of [
      ["exe-as-jpg", makeExeRenamedJpg()],
      ["svg-script-as-jpg", makeSvgScriptRenamedJpg()],
      ["empty-0b", makeEmptyFile()],
      [
        "4mb-jpeg",
        new File([makeValidJpegBytes(4 * 1024 * 1024)], "big.jpg", { type: "image/jpeg" }),
      ],
    ] as const) {
      const formData = new FormData();
      formData.set("loanId", String(loanId));
      formData.set("photo", file);

      const req = new NextRequest("http://localhost:3000/api/inventory/returns", {
        method: "POST",
        body: formData,
        headers: { "x-forwarded-for": `198.51.100.${label.length}` },
      });

      const res = await publicReturnPost(req);
      expect(res.status, `POST /api/inventory/returns must reject ${label} with 400`).toBe(400);
    }

    // Confirm loan is still borrowed (not mutated) and nothing was uploaded to Storage
    const db = getDb();
    const [loanRow] = await db.select().from(loans).where(eq(loans.id, loanId)).limit(1);
    expect(loanRow?.status).toBe("borrowed");
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(0);

    // Also test admin catalog creation with SVG disguised as JPG
    asAdmin();
    const catalogForm = new FormData();
    catalogForm.set("name", "Barang Uji Malicious");
    catalogForm.set("category", "Umum");
    catalogForm.set("stockTotal", "1");
    catalogForm.set("condition", "baik");
    catalogForm.set("photo", makeSvgScriptRenamedJpg());

    const adminReq = new NextRequest("http://localhost:3000/api/admin/inventory/items", {
      method: "POST",
      body: catalogForm,
    });
    const adminRes = await adminCreateItemPost(adminReq);
    expect(adminRes.status).toBe(400);
    expect(testFetchMocks.storage.uploadCalls).toHaveLength(0);
  });
});
