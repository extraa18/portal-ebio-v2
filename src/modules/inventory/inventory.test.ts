import { describe, expect, it } from "vitest";
import {
  computeAvailableStock,
  computeEffectiveLoanStatus,
  countInclusiveDays,
  dateRangesOverlap,
  formatInventoryWhatsAppMessage,
  formatOverdueReminderTelegramHtml,
} from "./availability";
import { createInventoryItemSchema, createLoanSchema } from "./types";

describe("inventory date overlap & stock calculation", () => {
  it("detects inclusive date range overlaps accurately", () => {
    expect(dateRangesOverlap("2026-12-15", "2026-12-17", "2026-12-17", "2026-12-19")).toBe(true);
    expect(dateRangesOverlap("2026-12-15", "2026-12-20", "2026-12-16", "2026-12-18")).toBe(true);
    expect(dateRangesOverlap("2026-12-15", "2026-12-16", "2026-12-17", "2026-12-19")).toBe(false);
    expect(dateRangesOverlap("2026-12-20", "2026-12-22", "2026-12-15", "2026-12-19")).toBe(false);
  });

  it("counts inclusive calendar days properly", () => {
    expect(countInclusiveDays("2026-12-15", "2026-12-15")).toBe(1);
    expect(countInclusiveDays("2026-12-15", "2026-12-17")).toBe(3);
  });

  it("computes effective overdue status dynamically without mutating DB", () => {
    expect(computeEffectiveLoanStatus("borrowed", "2026-12-14", "2026-12-15")).toBe("overdue");
    expect(computeEffectiveLoanStatus("borrowed", "2026-12-15", "2026-12-15")).toBe("borrowed");
    expect(computeEffectiveLoanStatus("returned", "2026-12-10", "2026-12-15")).toBe("returned");
    expect(computeEffectiveLoanStatus("cancelled", "2026-12-10", "2026-12-15")).toBe("cancelled");
    expect(computeEffectiveLoanStatus("pending_approval", "2026-12-10", "2026-12-15")).toBe(
      "pending_approval",
    );
  });

  it("never returns negative available stock", () => {
    expect(computeAvailableStock(5, 2)).toBe(3);
    expect(computeAvailableStock(5, 5)).toBe(0);
    expect(computeAvailableStock(5, 9)).toBe(0);
  });
});

describe("inventory Zod validation schemas", () => {
  it("validates loan payloads and rejects empty items or inverted date ranges", () => {
    const valid = createLoanSchema.safeParse({
      department: "MEDFO",
      purpose: "Dokumentasi Seminar Nasional",
      borrowDate: "2026-12-18",
      dueDate: "2026-12-20",
      borrowerName: "Rina Kartika",
      borrowerContact: "081234567890",
      items: [{ itemId: 1, qty: 2 }],
    });
    expect(valid.success).toBe(true);

    const inverted = createLoanSchema.safeParse({
      department: "MEDFO",
      purpose: "Rapat",
      borrowDate: "2026-12-20",
      dueDate: "2026-12-18",
      borrowerName: "Rina",
      borrowerContact: "081234567890",
      items: [{ itemId: 1, qty: 1 }],
    });
    expect(inverted.success).toBe(false);

    const emptyItems = createLoanSchema.safeParse({
      department: "MEDFO",
      purpose: "Rapat",
      borrowDate: "2026-12-20",
      dueDate: "2026-12-20",
      borrowerName: "Rina",
      borrowerContact: "081234567890",
      items: [],
    });
    expect(emptyItems.success).toBe(false);

    // F-30: impossible calendar dates must fail Zod validation cleanly (never reach Postgres)
    for (const [b, d] of [
      ["2026-99-99", "2026-99-99"],
      ["2026-02-29", "2026-03-01"],
      ["2026-04-31", "2026-05-01"],
      ["2026-13-01", "2026-13-02"],
    ]) {
      const badDate = createLoanSchema.safeParse({
        department: "MEDFO",
        purpose: "Uji Tanggal Mustahil",
        borrowDate: b,
        dueDate: d,
        borrowerName: "Rina",
        borrowerContact: "081234567890",
        items: [{ itemId: 1, qty: 1 }],
      });
      expect(badDate.success, `must reject ${b}..${d}`).toBe(false);
    }

    // Valid leap-year date must still pass
    expect(
      createLoanSchema.safeParse({
        department: "MEDFO",
        purpose: "Tahun Kabisat",
        borrowDate: "2028-02-29",
        dueDate: "2028-03-02",
        borrowerName: "Rina",
        borrowerContact: "081234567890",
        items: [{ itemId: 1, qty: 1 }],
      }).success,
    ).toBe(true);
  });

  it("validates catalog items and rejects negative stock", () => {
    expect(
      createInventoryItemSchema.safeParse({
        name: "Proyektor LCD",
        category: "Elektronik",
        stockTotal: 2,
        condition: "baik",
        active: true,
      }).success,
    ).toBe(true);

    expect(
      createInventoryItemSchema.safeParse({
        name: "Proyektor LCD",
        category: "Elektronik",
        stockTotal: -1,
        condition: "baik",
        active: true,
      }).success,
    ).toBe(false);

    // F-31: reject NUL/control chars and strip BiDi overrides on inventory schemas
    expect(
      createLoanSchema.safeParse({
        department: "MEDFO",
        purpose: "Acara\u0000NUL",
        borrowDate: "2026-12-18",
        dueDate: "2026-12-20",
        borrowerName: "Rina",
        borrowerContact: "081234567890",
        items: [{ itemId: 1, qty: 1 }],
      }).success,
    ).toBe(false);

    const loanWithBidi = createLoanSchema.safeParse({
      department: "MEDFO",
      purpose: "Dokumentasi \u202Egpj.exe\u202C",
      borrowDate: "2026-12-18",
      dueDate: "2026-12-20",
      borrowerName: "Rina \u200FKartika",
      borrowerContact: "081234567890",
      note: "Catatan\nBaris dua \u2066aman\u2069",
      items: [{ itemId: 1, qty: 1 }],
    });
    expect(loanWithBidi.success).toBe(true);
    if (loanWithBidi.success) {
      expect(loanWithBidi.data.purpose).toBe("Dokumentasi gpj.exe");
      expect(loanWithBidi.data.borrowerName).toBe("Rina Kartika");
      expect(loanWithBidi.data.note).toBe("Catatan\nBaris dua aman");
    }
  });
});

describe("inventory WhatsApp & Telegram formatters", () => {
  it("formats INV WhatsApp message cleanly with zero 4-byte emojis", () => {
    const { fullMessage, compactMessage } = formatInventoryWhatsAppMessage({
      code: "INV-0001",
      department: "PSDM",
      purpose: "Rapat Pleno E-BIO",
      borrowDate: "2026-12-18",
      dueDate: "2026-12-19",
      borrowerName: "Rina Kartika",
      borrowerContact: "6281234567890",
      items: [
        { itemId: 1, itemName: "Proyektor LCD", qty: 1 },
        { itemId: 2, itemName: "Kabel Roll 10m", qty: 2 },
      ],
      requireApproval: false,
      trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/INV-0001",
    });

    expect(fullMessage).toContain("*[INV-0001] PEMINJAMAN INVENTARIS*");
    expect(fullMessage).toContain("• *Status:* Dipinjam");
    expect(fullMessage).toContain("• Proyektor LCD (1x)");
    expect(fullMessage).toContain("• Kabel Roll 10m (2x)");
    expect(fullMessage).toContain("• *WA PJ:* 081234567890");
    expect(/[\uD800-\uDFFF]/.test(fullMessage)).toBe(false);
    expect(/[\uD800-\uDFFF]/.test(compactMessage)).toBe(false);
  });

  it("formats overdue Telegram HTML reminder safely with escaped HTML", () => {
    const html = formatOverdueReminderTelegramHtml({
      todayWib: "2026-12-20",
      loans: [
        {
          code: "INV-0004",
          department: "HUMAS",
          purpose: "Expo <Kampus> & Kunjungan",
          borrowerName: "Dimas <PJ>",
          borrowerContact: "6281234567890",
          dueDate: "2026-12-18",
          items: [{ itemId: 1, itemName: "HT Walkie Talkie", qty: 4 }],
          trackingUrl: "https://portal-ebio-v2.vercel.app/lacak/INV-0004",
        },
      ],
    });

    expect(html).toContain("[INV-0004]");
    expect(html).toContain("Expo &lt;Kampus&gt; &amp; Kunjungan");
    expect(html).toContain("Dimas &lt;PJ&gt;");
    expect(html).toContain('<a href="https://wa.me/6281234567890">081234567890</a>');
  });
});
