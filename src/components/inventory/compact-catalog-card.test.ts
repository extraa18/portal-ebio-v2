import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import seedItems from "@/db/seed-data/inventory.json";
import { createInventoryItemSchema, type CatalogItemView } from "@/modules/inventory/types";
import {
  clampCartToCatalog,
  computeNextCartQty,
  countCatalogByCategory,
  filterCatalogItems,
  getCatalogItemInitials,
} from "./catalog-utils";
import { CompactCatalogCard } from "./compact-catalog-card";

const SAMPLE_ITEMS: CatalogItemView[] = [
  {
    id: 1,
    name: "Kabel Olor",
    category: "Elektronik",
    description: "Satuan: pcs",
    storageLocation: "Box 2",
    stockTotal: 5,
    stockReserved: 2,
    stockAvailable: 3,
    photoPath: null,
    photoUrl: null,
    condition: "baik",
    active: true,
  },
  {
    id: 2,
    name: "Pompa Galon",
    category: "Elektronik",
    description: "Belum dicas dan ada yang pompanya rusak",
    storageLocation: "Box 2",
    stockTotal: 3,
    stockReserved: 0,
    stockAvailable: 3,
    photoPath: "items/sample.jpg",
    photoUrl:
      "https://example.supabase.co/storage/v1/object/public/inventory-catalog/items/sample.jpg",
    condition: "rusak_ringan",
    active: true,
  },
  {
    id: 3,
    name: "HDMI",
    category: "Elektronik",
    description: null,
    storageLocation: "Box 2",
    stockTotal: 1,
    stockReserved: 1,
    stockAvailable: 0,
    photoPath: null,
    photoUrl: null,
    condition: "baik",
    active: true,
  },
  {
    id: 4,
    name: "Paper Bag",
    category: "Logistik",
    description: "Satuan: biji",
    storageLocation: "Box 3",
    stockTotal: 10,
    stockReserved: 0,
    stockAvailable: 10,
    photoPath: null,
    photoUrl: null,
    condition: "baik",
    active: true,
  },
  {
    id: 5,
    name: "Kertas Timekeeper",
    category: "ATK",
    description: "Beberapa lungset",
    storageLocation: "Box 3",
    stockTotal: 4,
    stockReserved: 0,
    stockAvailable: 4,
    photoPath: null,
    photoUrl: null,
    condition: "rusak_ringan",
    active: true,
  },
];

describe("Compact catalog helpers (filtering, search, stepper bounds, clamping)", () => {
  it("filters by category and search query across name, category, location, and description", () => {
    expect(filterCatalogItems(SAMPLE_ITEMS, "all", "")).toHaveLength(5);
    expect(filterCatalogItems(SAMPLE_ITEMS, "Elektronik", "")).toHaveLength(3);
    expect(filterCatalogItems(SAMPLE_ITEMS, "Logistik", "").map((i) => i.name)).toEqual([
      "Paper Bag",
    ]);
    expect(filterCatalogItems(SAMPLE_ITEMS, "all", "box 3").map((i) => i.name)).toEqual([
      "Paper Bag",
      "Kertas Timekeeper",
    ]);
    expect(filterCatalogItems(SAMPLE_ITEMS, "Elektronik", "lungset")).toEqual([]);
    expect(filterCatalogItems(SAMPLE_ITEMS, "all", "lungset").map((i) => i.name)).toEqual([
      "Kertas Timekeeper",
    ]);
    expect(countCatalogByCategory(SAMPLE_ITEMS)).toEqual({
      ATK: 1,
      Elektronik: 3,
      Logistik: 1,
    });
  });

  it("enforces stepper stock bounds [0, stockAvailable] and removes zero entries", () => {
    const kabel = SAMPLE_ITEMS[0]!; // stockAvailable = 3
    const hdmi = SAMPLE_ITEMS[2]!; // stockAvailable = 0

    let cart = computeNextCartQty({}, kabel, 1);
    expect(cart).toEqual({ 1: 1 });

    cart = computeNextCartQty(cart, kabel, 99);
    expect(cart).toEqual({ 1: 3 });

    cart = computeNextCartQty(cart, kabel, -5);
    expect(cart).toEqual({});

    // Out-of-stock item can never enter cart
    cart = computeNextCartQty(cart, hdmi, 1);
    expect(cart).toEqual({});
  });

  it("clamps selected cart quantities when availability drops on date change", () => {
    const nextCatalog = SAMPLE_ITEMS.map((item) => {
      if (item.id === 1) return { ...item, stockAvailable: 1 };
      if (item.id === 4) return { ...item, stockAvailable: 0 };
      return item;
    });
    expect(clampCartToCatalog({ 1: 3, 4: 2 }, nextCatalog)).toEqual({ 1: 1 });
  });

  it("computes clean 2-letter uppercase initials for unknown categories", () => {
    expect(getCatalogItemInitials("Paper Bag")).toBe("PB");
    expect(getCatalogItemInitials("HDMI")).toBe("HD");
    expect(getCatalogItemInitials("A")).toBe("A");
  });
});

describe("CompactCatalogCard rendering & accessibility contract", () => {
  it("renders compact card with '3 dari 5', category, fixed-size no-photo fallback, description toggle, and exact aria-label", () => {
    const html = renderToStaticMarkup(
      React.createElement(CompactCatalogCard, {
        item: SAMPLE_ITEMS[0]!,
        selectedQty: 0,
        onQtyChange: () => {},
      }),
    );

    expect(html).toContain("Kabel Olor");
    expect(html).toContain("Elektronik");
    expect(html).toContain("3 dari 5");
    expect(html).toContain('aria-label="Tambah Kabel Olor"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("Satuan: pcs");
    expect(html).not.toContain("<img");
    expect(html).not.toContain("aspect-[16/9]");
    // Clean `baik` condition stays minimal without redundant tag
    expect(html).not.toContain("Kondisi: Baik");
    expect(html).not.toContain("Rusak ringan");
  });

  it("renders fixed 48x48 lazy img with sizes and 'Rusak ringan' indicator when photo & rusak_ringan exist", () => {
    const html = renderToStaticMarkup(
      React.createElement(CompactCatalogCard, {
        item: SAMPLE_ITEMS[1]!,
        selectedQty: 2,
        onQtyChange: () => {},
      }),
    );

    expect(html).toContain("<img");
    expect(html).toContain('width="48"');
    expect(html).toContain('height="48"');
    expect(html).toContain('loading="lazy"');
    expect(html).toContain('sizes="48px"');
    expect(html).toContain("Rusak ringan");
    expect(html).toContain('aria-label="Kurangi Pompa Galon"');
    expect(html).toContain('aria-label="Tambah Pompa Galon"');
    expect(html).toContain("2");
  });

  it("disables increment button once selectedQty reaches stockAvailable", () => {
    const html = renderToStaticMarkup(
      React.createElement(CompactCatalogCard, {
        item: SAMPLE_ITEMS[0]!, // stockAvailable = 3
        selectedQty: 3,
        onQtyChange: () => {},
      }),
    );

    expect(html).toMatch(/aria-label="Tambah Kabel Olor"[^>]*disabled/);
    expect(html).not.toMatch(/aria-label="Kurangi Kabel Olor"[^>]*disabled/);
  });

  it("renders out-of-stock item dimmed with 'Habis', disabled control, and omits description toggle when null", () => {
    const html = renderToStaticMarkup(
      React.createElement(CompactCatalogCard, {
        item: SAMPLE_ITEMS[2]!, // stockAvailable = 0, description = null
        selectedQty: 0,
        onQtyChange: () => {},
      }),
    );

    expect(html).toContain("Habis");
    expect(html).toContain("opacity-65");
    expect(html).toMatch(
      /<button[^>]*aria-label="Tambah HDMI"[^>]*disabled|<button[^>]*disabled[^>]*aria-label="Tambah HDMI"/,
    );
    expect(html).not.toContain('aria-expanded="false"');
  });
});

describe("D7 decorative text scan & inventory seed JSON integrity", () => {
  it("contains zero decorative filler phrases or 4-byte emojis in compact catalog UI", () => {
    const cardSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/inventory/compact-catalog-card.tsx"),
      "utf8",
    );
    const portalSrc = fs.readFileSync(
      path.resolve(process.cwd(), "src/components/inventory/inventory-portal.tsx"),
      "utf8",
    );
    const catalogStart = portalSrc.indexOf("{/* Catalog Explorer */}");
    const catalogEnd = portalSrc.indexOf("{/* Checkout / Borrower Details Form */}");
    expect(catalogStart).toBeGreaterThan(-1);
    expect(catalogEnd).toBeGreaterThan(catalogStart);
    const catalogSlice = portalSrc.slice(catalogStart, catalogEnd);

    const forbiddenPatterns = [
      /tips:/i,
      /catatan:/i,
      /rekomendasi/i,
      /populer/i,
      /favorit/i,
      /stok di bawah dihitung otomatis/i,
      /tambah ke daftar pinjam/i,
      /[\u{1F300}-\u{1FAFF}]/u,
    ];

    for (const pattern of forbiddenPatterns) {
      expect(cardSrc, `compact-catalog-card.tsx matched forbidden ${pattern}`).not.toMatch(pattern);
      expect(catalogSlice, `catalog section matched forbidden ${pattern}`).not.toMatch(pattern);
    }
  });

  it("keeps src/db/seed-data/inventory.json valid against createInventoryItemSchema (28 unique items, 3 categories, 3 rusak_ringan)", () => {
    expect(Array.isArray(seedItems)).toBe(true);
    expect(seedItems).toHaveLength(28);

    const seen = new Set<string>();
    const categories = new Set<string>();
    let rusakRinganCount = 0;

    for (const row of seedItems) {
      const parsed = createInventoryItemSchema.safeParse(row);
      expect(parsed.success, `Invalid seed item: ${JSON.stringify(row)}`).toBe(true);
      const key = `${row.name.toLowerCase()}||${(row.storageLocation ?? "").toLowerCase()}`;
      expect(seen.has(key), `Duplicate seed item: ${key}`).toBe(false);
      seen.add(key);
      categories.add(row.category);
      if (row.condition === "rusak_ringan") rusakRinganCount++;
    }

    expect([...categories].sort()).toEqual(["ATK", "Elektronik", "Logistik"]);
    expect(rusakRinganCount).toBe(3);
  });
});
