import type { ServiceFormConfig } from "@/modules/forms/types";

export const MAX_WA_ENCODED_TEXT_LENGTH = 1600;

const SHORT_DAYS_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"] as const;
const SHORT_MONTHS_ID = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

/**
 * Formats an ISO YYYY-MM-DD date string into human-readable Indonesian format,
 * e.g. `"2026-12-20"` -> `"Min, 20 Des 2026"` (matches PRD 4.3).
 */
export function formatHumanDateId(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));

  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
    return isoDate;
  }

  const weekday = SHORT_DAYS_ID[dt.getUTCDay()];
  const monthLabel = SHORT_MONTHS_ID[month - 1];
  return `${weekday}, ${day} ${monthLabel} ${year}`;
}

export function formatTimeWib(timeStr: string): string {
  return timeStr.replace(":", ".");
}

export function formatPhoneForDisplay(phone: string): string {
  const clean = phone.replace(/\D/g, "");
  if (clean.startsWith("628")) {
    return `0${clean.slice(2)}`;
  }
  return phone;
}

export interface FormatMessageParams {
  config: ServiceFormConfig;
  code: string;
  payload: Record<string, unknown>;
  trackingUrl: string;
  intro?: string;
}

/**
 * Generates a consistently ordered, easy-to-scan WhatsApp message directly from
 * a `ServiceFormConfig` (bold labels, human Indonesian dates, section markers only).
 */
export function formatWhatsAppMessage(params: FormatMessageParams): {
  fullMessage: string;
  compactMessage: string;
} {
  const { config, code, payload, trackingUrl, intro } = params;
  const lines: string[] = [];

  if (intro?.trim()) {
    lines.push(intro.trim());
    lines.push("");
  }

  lines.push(`*[${code}] ${config.title.toUpperCase()}*`);
  lines.push("");

  // Group fields by messageSection preserving config order
  const sections = new Map<string, Array<{ label: string; value: string }>>();

  const tanpaJam = payload.tanpaJamKhusus === true;
  let emittedTimeRange = false;

  for (const field of config.fields) {
    if (field.hideInMessage) continue;

    // Combine jamMulai + jamSelesai cleanly into one "Waktu" line for Surat
    if (field.name === "jamMulai" || field.name === "jamSelesai") {
      if (emittedTimeRange) continue;
      emittedTimeRange = true;
      const sectionName = field.messageSection ?? "Jadwal & Lokasi";
      const list = sections.get(sectionName) ?? [];
      if (tanpaJam) {
        list.push({ label: "Waktu", value: "Tidak memerlukan jam khusus" });
      } else {
        const mulai = typeof payload.jamMulai === "string" ? payload.jamMulai.trim() : "";
        const selesai = typeof payload.jamSelesai === "string" ? payload.jamSelesai.trim() : "";
        if (mulai && selesai) {
          list.push({
            label: "Waktu",
            value: `${formatTimeWib(mulai)} – ${formatTimeWib(selesai)} WIB`,
          });
        } else if (mulai) {
          list.push({ label: "Waktu", value: `${formatTimeWib(mulai)} WIB` });
        }
      }
      sections.set(sectionName, list);
      continue;
    }

    const raw = payload[field.name];
    let formattedValue = "";

    if (Array.isArray(raw)) {
      const items = raw.map((v) => String(v).trim()).filter(Boolean);
      if (field.type === "url-list" && items.length > 1) {
        formattedValue = `\n  ${items.map((u, idx) => `${idx + 1}. ${u}`).join("\n  ")}`;
      } else {
        formattedValue = items.join(", ");
      }
    } else if (typeof raw === "string") {
      const trimmed = raw.trim();
      if (!trimmed) continue;
      if (field.type === "date") {
        formattedValue = formatHumanDateId(trimmed);
      } else if (field.type === "tel") {
        formattedValue = formatPhoneForDisplay(trimmed);
      } else if (field.type === "time") {
        formattedValue = `${formatTimeWib(trimmed)} WIB`;
      } else {
        formattedValue = trimmed;
      }
    } else {
      continue;
    }

    if (!formattedValue) continue;

    const sectionName = field.messageSection ?? "Detail";
    const list = sections.get(sectionName) ?? [];
    list.push({ label: field.messageLabel ?? field.label, value: formattedValue });
    sections.set(sectionName, list);
  }

  // Avoid 4-byte supplementary-plane emojis in `wa.me/?text=` URLs because WhatsApp Desktop
  // (Windows) & web redirect handlers corrupt them into U+FFFD (``). Pure bold headers + BMP bullets
  // stay 100% crisp across Windows, Android, iOS, and Web.
  for (const [sectionName, entries] of sections.entries()) {
    if (entries.length === 0) continue;
    lines.push(`*${sectionName}*`);
    for (const entry of entries) {
      lines.push(`• *${entry.label}:* ${entry.value}`);
    }
    lines.push("");
  }

  lines.push(`*Lacak status:* ${trackingUrl}`);
  const fullMessage = lines.join("\n").trim();

  // Compact fallback used if `encodeURIComponent(fullMessage)` exceeds safe wa.me URL limits (DEC-013)
  const titleVal = String(payload[config.titleField] ?? "").trim();
  const deptVal = config.departmentField
    ? String(payload[config.departmentField] ?? "").trim()
    : "";
  const dueVal = config.dueDateField ? String(payload[config.dueDateField] ?? "").trim() : "";

  const compactLines: string[] = [
    intro?.trim() || `Halo ${config.unit}, ada pengajuan baru:`,
    "",
    `*[${code}] ${config.title.toUpperCase()}*`,
    ...(deptVal ? [`• *Departemen:* ${deptVal}`] : []),
    ...(titleVal ? [`• *Kegiatan:* ${titleVal}`] : []),
    ...(dueVal ? [`• *Deadline:* ${formatHumanDateId(dueVal)}`] : []),
    "",
    `*Detail & status:* ${trackingUrl}`,
    "_(Pesan diringkas karena batas panjang URL WhatsApp — rincian lengkap tersimpan di tiket.)_",
  ];

  return {
    fullMessage,
    compactMessage: compactLines.join("\n").trim(),
  };
}

export interface WhatsAppLinkPayload {
  waUrl: string;
  fullMessage: string;
  waMessage: string;
  wasCompacted: boolean;
  hasCpNumber: boolean;
}

/**
 * Builds a reliable `https://wa.me` link that respects mobile browser URL length caps (DEC-013).
 * Falls back cleanly to `https://wa.me/?text=...` (WhatsApp contact picker) if CP number is unset.
 */
export function buildWhatsAppLink(params: {
  cpWhatsapp?: string | null;
  fullMessage: string;
  compactMessage: string;
}): WhatsAppLinkPayload {
  const digits = (params.cpWhatsapp ?? "").replace(/\D/g, "");
  const normalizedCp = digits.startsWith("08") ? `62${digits.slice(1)}` : digits;
  const hasCpNumber = normalizedCp.length >= 10;

  const encodedFull = encodeURIComponent(params.fullMessage);
  const wasCompacted = encodedFull.length > MAX_WA_ENCODED_TEXT_LENGTH;
  const waMessage = wasCompacted ? params.compactMessage : params.fullMessage;
  const encodedSelected = wasCompacted ? encodeURIComponent(params.compactMessage) : encodedFull;

  const base = hasCpNumber ? `https://wa.me/${normalizedCp}` : "https://wa.me/";
  const waUrl = `${base}?text=${encodedSelected}`;

  return {
    waUrl,
    fullMessage: params.fullMessage,
    waMessage,
    wasCompacted,
    hasCpNumber,
  };
}
