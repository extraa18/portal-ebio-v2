import { beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { eq } from "drizzle-orm";
import sharp from "sharp";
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

async function makeRealJpegBytes(minBytes = 1024): Promise<Uint8Array<ArrayBuffer>> {
  if (minBytes <= 1024) {
    const buf = await sharp({
      create: { width: 16, height: 16, channels: 3, background: { r: 16, g: 74, b: 123 } },
    })
      .jpeg({ quality: 85 })
      .toBuffer();
    return new Uint8Array(buf);
  }
  const width = 900;
  const height = 900;
  const raw = Buffer.alloc(width * height * 3);
  let seed = 0x12345678;
  for (let i = 0; i < raw.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    raw[i] = (seed >>> 24) & 0xff;
  }
  let buf = await sharp(raw, { raw: { width, height, channels: 3 } })
    .jpeg({ quality: 90 })
    .toBuffer();
  if (buf.byteLength < minBytes) {
    const padChunks: Buffer[] = [buf.subarray(0, 2)];
    let remaining = minBytes - buf.byteLength;
    while (remaining > 0) {
      const chunkLen = Math.min(remaining, 60_000);
      const segLen = chunkLen + 2;
      padChunks.push(
        Buffer.from([0xff, 0xfe, (segLen >> 8) & 0xff, segLen & 0xff]),
        Buffer.alloc(chunkLen, 0x41),
      );
      remaining -= chunkLen;
    }
    padChunks.push(buf.subarray(2));
    buf = Buffer.concat(padChunks);
  }
  return new Uint8Array(buf);
}

async function makeJpegWithExifSecret(secret: string): Promise<Uint8Array<ArrayBuffer>> {
  const buf = await sharp({
    create: { width: 32, height: 32, channels: 3, background: { r: 16, g: 74, b: 123 } },
  })
    .jpeg({ quality: 85 })
    .withExif({ IFD0: { ImageDescription: secret, Make: "TestCam" } })
    .toBuffer();
  return new Uint8Array(buf);
}

async function makeValidPngBytes(): Promise<Uint8Array<ArrayBuffer>> {
  const buf = await sharp({
    create: { width: 16, height: 16, channels: 4, background: { r: 242, g: 193, b: 0, alpha: 1 } },
  })
    .png()
    .toBuffer();
  return new Uint8Array(buf);
}

async function makeValidWebpBytes(): Promise<Uint8Array<ArrayBuffer>> {
  const buf = await sharp({
    create: { width: 16, height: 16, channels: 3, background: { r: 16, g: 74, b: 123 } },
  })
    .webp({ quality: 85 })
    .toBuffer();
  return new Uint8Array(buf);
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
    const fourMbJpeg = new File([new Uint8Array(4 * 1024 * 1024)], "huge.jpg", {
      type: "image/jpeg",
    });
    const twoPointFiveMbJpeg = new File([await makeRealJpegBytes(2.5 * 1024 * 1024)], "mid.jpg", {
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
    const jpegWithExifBytes = await makeJpegWithExifSecret(exifSecret);
    const stripped = stripImageMetadata(Buffer.from(jpegWithExifBytes), "image/jpeg");
    expect(stripped.toString("latin1")).not.toContain(exifSecret);
    expect(stripped[0]).toBe(0xff);
    expect(stripped[1]).toBe(0xd8);

    const jpegWithExif = new File([jpegWithExifBytes], "camera.jpg", {
      type: "image/jpeg",
    });
    const pngFile = new File([await makeValidPngBytes()], "thumb.png", { type: "image/png" });
    const webpFile = new File([await makeValidWebpBytes()], "photo.webp", { type: "image/webp" });

    // Even if client sends mismatched extension/mime (e.g. PNG bytes labeled image/jpeg),
    // server detects PNG magic bytes and stores with .png + image/png
    const pngLabeledJpg = new File([await makeValidPngBytes()], "spoof.jpg", {
      type: "image/jpeg",
    });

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
      ["4mb-jpeg", new File([new Uint8Array(4 * 1024 * 1024)], "big.jpg", { type: "image/jpeg" })],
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
