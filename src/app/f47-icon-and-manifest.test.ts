import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "./manifest";

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function readPngInfo(filePath: string): { size: number; width: number; height: number } {
  const buf = fs.readFileSync(filePath);
  expect(buf.subarray(0, 8).equals(PNG_MAGIC), `${filePath} must be a valid PNG`).toBe(true);
  // PNG IHDR chunk width (bytes 16..19) and height (bytes 20..23), big-endian uint32
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { size: buf.byteLength, width, height };
}

describe("F-47 — Optimized favicon, apple-icon, and manifest icon dimensions & sizes", () => {
  it("compresses src/app/icon.png to a compact square favicon (<= 20 KiB, <= 192x192)", () => {
    const iconPath = path.resolve(process.cwd(), "src/app/icon.png");
    const info = readPngInfo(iconPath);
    expect(info.width).toBe(info.height);
    expect(info.width).toBeGreaterThanOrEqual(48);
    expect(info.width).toBeLessThanOrEqual(192);
    expect(info.size).toBeLessThanOrEqual(20 * 1024);
  });

  it("provides a dedicated 180x180 src/app/apple-icon.png (<= 25 KiB)", () => {
    const applePath = path.resolve(process.cwd(), "src/app/apple-icon.png");
    expect(fs.existsSync(applePath), "src/app/apple-icon.png must exist").toBe(true);
    const info = readPngInfo(applePath);
    expect(info.width).toBe(180);
    expect(info.height).toBe(180);
    expect(info.size).toBeLessThanOrEqual(25 * 1024);
  });

  it("manifest references dedicated 192x192 and 512x512 icons without duplicating /icon.png", () => {
    const mf = manifest();
    const icons = mf.icons ?? [];
    expect(icons.length).toBeGreaterThanOrEqual(2);
    expect(icons.some((i) => i.src === "/icon.png")).toBe(false);

    const icon192 = icons.find((i) => i.sizes === "192x192");
    const icon512 = icons.find((i) => i.sizes === "512x512");
    expect(icon192?.src).toBe("/icon-192.png");
    expect(icon512?.src).toBe("/icon-512.png");

    const info192 = readPngInfo(path.resolve(process.cwd(), "public/icon-192.png"));
    expect(info192.width).toBe(192);
    expect(info192.height).toBe(192);
    expect(info192.size).toBeLessThanOrEqual(25 * 1024);

    const info512 = readPngInfo(path.resolve(process.cwd(), "public/icon-512.png"));
    expect(info512.width).toBe(512);
    expect(info512.height).toBe(512);
    expect(info512.size).toBeLessThanOrEqual(40 * 1024);
  });
});
