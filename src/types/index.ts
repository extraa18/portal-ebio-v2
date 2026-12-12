export type ServiceType = "surat" | "desain" | "konsul" | "inventaris";

export type TicketStatus = "baru" | "diproses" | "selesai" | "ditolak" | "dibatalkan";

export type AdminRole = "admin" | "operator";

export type LoanStatus = "pending_approval" | "borrowed" | "returned" | "cancelled";

export type ItemCondition = "baik" | "rusak_ringan" | "perbaikan" | "tidak_layak";

export const SERVICE_PREFIX_MAP: Record<ServiceType, string> = {
  surat: "SRT",
  desain: "DSN",
  konsul: "KSL",
  inventaris: "INV",
};
