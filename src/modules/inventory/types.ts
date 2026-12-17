import { z } from "zod";
import { isValidCalendarDate } from "@/lib/date-utils";
import { safeZodText } from "@/lib/text-sanitize";
import type { ItemCondition, LoanStatus } from "@/types";

export type EffectiveLoanStatus = LoanStatus | "overdue";

export interface InventoryPolicy {
  requireApproval: boolean;
  maxLoanDays: number;
  reminderHourWib: number;
}

export const DEFAULT_INVENTORY_POLICY: InventoryPolicy = {
  requireApproval: false,
  maxLoanDays: 14,
  reminderHourWib: 8,
};

export const inventoryPolicySchema = z.object({
  requireApproval: z.boolean(),
  maxLoanDays: z.number().int().min(1).max(60),
  reminderHourWib: z.number().int().min(0).max(23).default(8),
});

export const itemConditionSchema = z.enum(["baik", "rusak_ringan", "perbaikan", "tidak_layak"]);

export const createInventoryItemSchema = z.object({
  name: safeZodText(z.string().min(2, "Nama barang minimal 2 karakter.").max(120)),
  category: safeZodText(z.string().min(2, "Kategori wajib diisi.").max(60)),
  description: safeZodText(z.string().max(400), { multiline: true }).optional().default(""),
  storageLocation: safeZodText(z.string().max(80)).optional().default(""),
  stockTotal: z.number().int().min(0, "Stok tidak boleh negatif.").max(999),
  condition: itemConditionSchema.default("baik"),
  active: z.boolean().default(true),
});

export const updateInventoryItemSchema = createInventoryItemSchema.partial().extend({
  removePhoto: z.boolean().optional(),
});

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const loanItemInputSchema = z.object({
  itemId: z.number().int().positive(),
  qty: z.number().int().min(1, "Jumlah minimal 1.").max(999),
});

const calendarDateSchema = (label: string) =>
  z
    .string()
    .regex(ISO_DATE_RE, `Format ${label} tidak valid.`)
    .refine(
      isValidCalendarDate,
      `${label.charAt(0).toUpperCase()}${label.slice(1)} tidak valid di kalender.`,
    );

export const createLoanSchema = z
  .object({
    department: safeZodText(z.string().min(1, "Departemen pengaju wajib dipilih.").max(60)),
    purpose: safeZodText(z.string().min(3, "Keperluan proker wajib diisi.").max(200)),
    borrowDate: calendarDateSchema("tanggal pinjam"),
    dueDate: calendarDateSchema("tanggal kembali"),
    borrowerName: safeZodText(z.string().min(2, "Nama PJ wajib diisi.").max(100)),
    borrowerContact: safeZodText(z.string().min(8, "Nomor WhatsApp PJ wajib diisi.").max(20)),
    note: safeZodText(z.string().max(400), { multiline: true }).optional().default(""),
    items: z
      .array(loanItemInputSchema)
      .min(1, "Pilih minimal satu barang dari katalog.")
      .max(25, "Maksimal 25 jenis barang dalam satu peminjaman."),
  })
  .refine((val) => val.dueDate >= val.borrowDate, {
    path: ["dueDate"],
    message: "Tanggal kembali tidak boleh lebih awal dari tanggal pinjam.",
  });

export interface CatalogItemView {
  id: number;
  name: string;
  category: string;
  description: string | null;
  storageLocation: string | null;
  stockTotal: number;
  stockReserved: number;
  stockAvailable: number;
  photoPath: string | null;
  photoUrl: string | null;
  condition: ItemCondition;
  active: boolean;
}

export interface LoanItemSummary {
  itemId: number;
  itemName: string;
  qty: number;
}

export interface PublicLoanView {
  id: number;
  ticketCode: string;
  department: string | null;
  borrowDate: string;
  dueDate: string;
  returnedAt: string | null;
  status: LoanStatus;
  effectiveStatus: EffectiveLoanStatus;
  items: LoanItemSummary[];
  createdAt: string;
}

export interface AdminLoanView extends PublicLoanView {
  ticketId: number;
  purpose: string;
  borrowerName: string | null;
  borrowerContact: string | null;
  note: string | null;
  returnConditionNote: string | null;
  contactAnonymizedAt: string | null;
  hasReturnPhoto: boolean;
  returnPhotoDeleted: boolean;
}

export const ITEM_CONDITION_LABELS: Record<ItemCondition, string> = {
  baik: "Baik",
  rusak_ringan: "Rusak Ringan",
  perbaikan: "Dalam Perbaikan",
  tidak_layak: "Tidak Layak Pakai",
};
