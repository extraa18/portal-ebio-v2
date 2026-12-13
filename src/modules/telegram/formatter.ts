import type { TicketRow } from "@/db/schema";
import { getServiceFormConfig } from "@/modules/forms/registry";
import {
  formatHumanDateId,
  formatPhoneForDisplay,
  formatTimeWib,
} from "@/modules/tickets/message-template";
import type { PublicTicketView } from "@/modules/tickets/service";
import type { ServiceType, TicketStatus } from "@/types";
import type {
  TelegramInlineKeyboardButton,
  TelegramInlineKeyboardMarkup,
  TelegramUser,
} from "./types";

const SERVICE_LABEL_MAP: Record<ServiceType, string> = {
  surat: "PERMINTAAN SURAT",
  desain: "REQUEST DESAIN",
  konsul: "KONSUL DESAIN",
  inventaris: "PEMINJAMAN INVENTARIS",
};

const STATUS_BADGE_TEXT: Record<TicketStatus, string> = {
  baru: "🆕 Baru (Menunggu diambil)",
  diproses: "⏳ Sedang Diproses",
  selesai: "✅ Selesai",
  ditolak: "❌ Ditolak",
  dibatalkan: "🚫 Dibatalkan",
};

export const TELEGRAM_SAFE_HTML_LIMIT = 3900;

const TRUNCATION_NOTE_HTML = "\n\n<i>… (pesan diringkas; lihat detail lengkap di Admin Panel)</i>";

// Atomic tokenizer for Telegram HTML subset: tags, HTML entities, or whole Unicode code points
const TELEGRAM_HTML_TOKEN_RE =
  /(<\/?[a-zA-Z]+(?:\s+[^>]*)?>|&(?:amp|lt|gt|quot|#\d+|#x[0-9a-fA-F]+);|[\s\S])/gu;

/**
 * Safely truncates a Telegram HTML message to `<= maxLength` characters (default 3,900,
 * safely under Telegram's 4,096-character hard limit) without ever splitting an HTML tag,
 * HTML entity (`&amp;`, `&lt;`, `&gt;`, `&quot;`), or UTF-16 surrogate pair, while properly
 * closing all open tags in LIFO order and preserving an optional footer (e.g. tracking link).
 */
export function truncateTelegramHtmlSafely(
  bodyHtml: string,
  maxLength = TELEGRAM_SAFE_HTML_LIMIT,
  footerHtml?: string,
): string {
  const cleanBody = bodyHtml.trim();
  const cleanFooter = footerHtml?.trim() ?? "";
  const combined = cleanFooter ? `${cleanBody}\n\n${cleanFooter}` : cleanBody;

  if (combined.length <= maxLength) {
    return combined;
  }

  const footerBlock = cleanFooter ? `\n\n${cleanFooter}` : "";
  const suffixBudget = TRUNCATION_NOTE_HTML.length + footerBlock.length;
  const effectiveBodyLimit = Math.max(0, maxLength - suffixBudget);

  const pieces: Array<{ text: string; openTag?: string }> = [];
  const openTags: string[] = [];
  let currentLength = 0;

  const closingTagsLength = (tags: readonly string[]) =>
    tags.reduce((sum, tag) => sum + tag.length + 3, 0);

  for (const match of cleanBody.matchAll(TELEGRAM_HTML_TOKEN_RE)) {
    const token = match[0]!;

    if (token.startsWith("</")) {
      const tagName = /^<\/([a-zA-Z]+)/.exec(token)?.[1]?.toLowerCase();
      if (tagName && openTags.length > 0 && openTags[openTags.length - 1] === tagName) {
        openTags.pop();
      }
      pieces.push({ text: token });
      currentLength += token.length;
      continue;
    }

    if (token.startsWith("<")) {
      const tagName = /^<([a-zA-Z]+)/.exec(token)?.[1]?.toLowerCase();
      const projectedTags = tagName ? [...openTags, tagName] : openTags;
      if (currentLength + token.length + closingTagsLength(projectedTags) > effectiveBodyLimit) {
        break;
      }
      if (tagName) {
        openTags.push(tagName);
      }
      pieces.push({ text: token, openTag: tagName });
      currentLength += token.length;
      continue;
    }

    // Entity (`&amp;`, etc.) or single Unicode code point: atomic, never split
    if (currentLength + token.length + closingTagsLength(openTags) > effectiveBodyLimit) {
      break;
    }
    pieces.push({ text: token });
    currentLength += token.length;
  }

  // Drop trailing empty opening tags (e.g., dangling `<b>` or `<a href="...">` with no content)
  while (pieces.length > 0 && pieces[pieces.length - 1]?.openTag) {
    const dropped = pieces.pop();
    if (dropped?.openTag && openTags[openTags.length - 1] === dropped.openTag) {
      openTags.pop();
    }
  }

  const closingTags = [...openTags]
    .reverse()
    .map((tag) => `</${tag}>`)
    .join("");

  const truncatedBody = `${pieces
    .map((p) => p.text)
    .join("")
    .trimEnd()}${closingTags}`;
  return `${truncatedBody}${TRUNCATION_NOTE_HTML}${footerBlock}`.slice(0, maxLength);
}

/**
 * Escapes HTML special characters for Telegram `parse_mode: "HTML"` (PRD 4.4 / Prompt 4).
 */
export function escapeTelegramHtml(input: string): string {
  return input
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function truncateText(input: string, maxLen: number): string {
  if (input.length <= maxLen) return input;
  return `${input.slice(0, maxLen - 1).trimEnd()}…`;
}

/**
 * Telegram rejects non-HTTPS or localhost URLs inside inline keyboard `url` buttons.
 */
export function isTelegramButtonUrlSafe(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".local")) return false;
    return true;
  } catch {
    return false;
  }
}

export function formatTelegramActorName(user: TelegramUser): string {
  const full = [user.first_name, user.last_name].filter(Boolean).join(" ").trim();
  if (full) return truncateText(full, 80);
  if (user.username) return `@${user.username}`;
  return `Pengurus #${user.id}`;
}

/**
 * Builds the direct `/admin/inventaris` URL for an `INV-*` ticket.
 * When `status === "baru"` (meaning `requireApproval` is active / `pending_approval`),
 * links directly to the pending approval screen in Admin > Inventaris (DEC-021).
 */
export function buildInventoryAdminUrl(origin: string, ticketStatus: TicketStatus): string {
  const cleanOrigin = origin.replace(/\/$/, "");
  return ticketStatus === "baru"
    ? `${cleanOrigin}/admin/inventaris?tab=loans&status=pending_approval`
    : `${cleanOrigin}/admin/inventaris?tab=loans`;
}

export function buildTicketInlineKeyboard(params: {
  ticketId: number;
  status: TicketStatus;
  adminUrl: string;
  trackingUrl: string;
  service?: ServiceType;
  inventoryAdminUrl?: string;
}): TelegramInlineKeyboardMarkup | null {
  const rows: TelegramInlineKeyboardButton[][] = [];
  const canUseAdminUrl = isTelegramButtonUrlSafe(params.adminUrl);
  const canUseTrackingUrl = isTelegramButtonUrlSafe(params.trackingUrl);

  // DEC-021 (Option a): INV-* tickets never expose Telegram claim/complete buttons;
  // all inventory status mutations occur through Admin > Inventaris to preserve stock sync.
  if (params.service === "inventaris") {
    const targetAdminUrl = params.inventoryAdminUrl ?? params.adminUrl;
    const canUseInventoryUrl = isTelegramButtonUrlSafe(targetAdminUrl);
    const row: TelegramInlineKeyboardButton[] = [];
    if (canUseInventoryUrl) {
      row.push({
        text: params.status === "baru" ? "✅ Tinjau Persetujuan" : "📦 Buka Admin Inventaris",
        url: targetAdminUrl,
      });
    }
    if (canUseTrackingUrl) {
      row.push({ text: "🔎 Lacak Publik", url: params.trackingUrl });
    }
    if (row.length > 0) rows.push(row);
    return rows.length > 0 ? { inline_keyboard: rows } : null;
  }

  if (params.status === "baru") {
    rows.push([
      { text: "✋ Ambil", callback_data: `ticket:claim:${params.ticketId}` },
      { text: "✅ Selesai", callback_data: `ticket:complete:${params.ticketId}` },
    ]);
    if (canUseAdminUrl) {
      rows.push([{ text: "🔗 Buka di Admin", url: params.adminUrl }]);
    }
  } else if (params.status === "diproses") {
    const row: TelegramInlineKeyboardButton[] = [
      { text: "✅ Selesai", callback_data: `ticket:complete:${params.ticketId}` },
    ];
    if (canUseAdminUrl) {
      row.push({ text: "🔗 Buka di Admin", url: params.adminUrl });
    }
    rows.push(row);
  } else {
    const row: TelegramInlineKeyboardButton[] = [];
    if (canUseAdminUrl) {
      row.push({ text: "🔗 Buka di Admin", url: params.adminUrl });
    }
    if (canUseTrackingUrl) {
      row.push({ text: "🔎 Lacak Publik", url: params.trackingUrl });
    }
    if (row.length > 0) rows.push(row);
  }

  return rows.length > 0 ? { inline_keyboard: rows } : null;
}

/**
 * Formats a ticket notification message for Telegram CP group topics using strict HTML escaping.
 */
export function formatTelegramTicketHtml(params: {
  ticket: Pick<
    TicketRow,
    | "code"
    | "service"
    | "status"
    | "title"
    | "department"
    | "dueDate"
    | "assignedName"
    | "requesterName"
    | "requesterContact"
    | "payload"
  >;
  trackingUrl: string;
  adminUrl: string;
  inventoryAdminUrl?: string;
}): string {
  const { ticket, trackingUrl } = params;
  const serviceTitle = SERVICE_LABEL_MAP[ticket.service];
  const lines: string[] = [
    `<b>[${escapeTelegramHtml(ticket.code)}] ${escapeTelegramHtml(serviceTitle)}</b>`,
    `Status: <b>${escapeTelegramHtml(STATUS_BADGE_TEXT[ticket.status])}</b>`,
  ];

  if (ticket.assignedName) {
    lines.push(`Ditangani oleh: <b>${escapeTelegramHtml(ticket.assignedName)}</b>`);
  }

  lines.push("");

  const payload = (ticket.payload ?? {}) as Record<string, unknown>;
  const config = ticket.service !== "inventaris" ? getServiceFormConfig(ticket.service) : null;

  if (config) {
    const sections = new Map<string, Array<{ label: string; htmlValue: string }>>();
    const tanpaJam = payload.tanpaJamKhusus === true;
    let emittedTimeRange = false;

    for (const field of config.fields) {
      if (field.hideInMessage) continue;

      if (field.name === "jamMulai" || field.name === "jamSelesai") {
        if (emittedTimeRange) continue;
        emittedTimeRange = true;
        const sectionName = field.messageSection ?? "Jadwal & Lokasi";
        const list = sections.get(sectionName) ?? [];
        if (tanpaJam) {
          list.push({ label: "Waktu", htmlValue: "Tidak memerlukan jam khusus" });
        } else {
          const mulai = typeof payload.jamMulai === "string" ? payload.jamMulai.trim() : "";
          const selesai = typeof payload.jamSelesai === "string" ? payload.jamSelesai.trim() : "";
          if (mulai && selesai) {
            list.push({
              label: "Waktu",
              htmlValue: escapeTelegramHtml(
                `${formatTimeWib(mulai)} – ${formatTimeWib(selesai)} WIB`,
              ),
            });
          } else if (mulai) {
            list.push({
              label: "Waktu",
              htmlValue: escapeTelegramHtml(`${formatTimeWib(mulai)} WIB`),
            });
          }
        }
        sections.set(sectionName, list);
        continue;
      }

      const raw = payload[field.name];
      let htmlValue = "";

      if (Array.isArray(raw)) {
        const items = raw.map((v) => String(v).trim()).filter(Boolean);
        if (items.length > 0) {
          if (field.type === "url-list") {
            htmlValue = items
              .slice(0, 6)
              .map((u, idx) => `\n  ${idx + 1}. ${escapeTelegramHtml(u)}`)
              .join("");
          } else {
            htmlValue = escapeTelegramHtml(truncateText(items.join(", "), 450));
          }
        }
      } else if (typeof raw === "string") {
        const trimmed = raw.trim();
        if (!trimmed) continue;

        if (field.type === "date") {
          htmlValue = escapeTelegramHtml(formatHumanDateId(trimmed));
        } else if (field.type === "tel") {
          const displayPhone = formatPhoneForDisplay(trimmed);
          const digits = trimmed.replace(/\D/g, "");
          const waDigits = digits.startsWith("08") ? `62${digits.slice(1)}` : digits;
          htmlValue =
            waDigits.length >= 10
              ? `<a href="https://wa.me/${escapeTelegramHtml(waDigits)}">${escapeTelegramHtml(displayPhone)}</a>`
              : escapeTelegramHtml(displayPhone);
        } else if (field.type === "time") {
          htmlValue = escapeTelegramHtml(`${formatTimeWib(trimmed)} WIB`);
        } else {
          htmlValue = escapeTelegramHtml(truncateText(trimmed, 500));
        }
      } else {
        continue;
      }

      if (!htmlValue) continue;
      const sectionName = field.messageSection ?? "Detail";
      const list = sections.get(sectionName) ?? [];
      list.push({ label: field.messageLabel ?? field.label, htmlValue });
      sections.set(sectionName, list);
    }

    for (const [sectionName, entries] of sections.entries()) {
      if (entries.length === 0) continue;
      lines.push(`<b>${escapeTelegramHtml(sectionName)}</b>`);
      for (const entry of entries) {
        lines.push(`• <b>${escapeTelegramHtml(entry.label)}:</b> ${entry.htmlValue}`);
      }
      lines.push("");
    }
  } else {
    // Rich summary for inventory (`INV`) tickets
    lines.push(`• <b>Keperluan:</b> ${escapeTelegramHtml(ticket.title)}`);
    if (ticket.department) {
      lines.push(`• <b>Departemen:</b> ${escapeTelegramHtml(ticket.department)}`);
    }
    const borrowDate = typeof payload.borrowDate === "string" ? payload.borrowDate : "";
    if (borrowDate && ticket.dueDate) {
      lines.push(
        `• <b>Jadwal:</b> ${escapeTelegramHtml(formatHumanDateId(borrowDate))} – ${escapeTelegramHtml(formatHumanDateId(ticket.dueDate))}`,
      );
    } else if (ticket.dueDate) {
      lines.push(
        `• <b>Tanggal Kembali:</b> ${escapeTelegramHtml(formatHumanDateId(ticket.dueDate))}`,
      );
    }
    if (Array.isArray(payload.items) && payload.items.length > 0) {
      const itemsHtml = payload.items
        .map((it) => {
          const rec = it as { itemName?: unknown; qty?: unknown };
          return rec.itemName
            ? `\n  - ${escapeTelegramHtml(String(rec.itemName))} (${Number(rec.qty ?? 1)}x)`
            : "";
        })
        .filter(Boolean)
        .join("");
      if (itemsHtml) {
        lines.push(`• <b>Daftar Barang:</b>${itemsHtml}`);
      }
    }
    if (ticket.requesterName) {
      lines.push(`• <b>PJ:</b> ${escapeTelegramHtml(ticket.requesterName)}`);
    }
    if (ticket.requesterContact) {
      const digits = ticket.requesterContact.replace(/\D/g, "");
      const waDigits = digits.startsWith("08") ? `62${digits.slice(1)}` : digits;
      const displayPhone = formatPhoneForDisplay(ticket.requesterContact);
      lines.push(
        `• <b>WA PJ:</b> ${
          waDigits.length >= 10
            ? `<a href="https://wa.me/${escapeTelegramHtml(waDigits)}">${escapeTelegramHtml(displayPhone)}</a>`
            : escapeTelegramHtml(displayPhone)
        }`,
      );
    }
    if (typeof payload.note === "string" && payload.note.trim()) {
      lines.push(`• <b>Catatan:</b> ${escapeTelegramHtml(truncateText(payload.note.trim(), 300))}`);
    }
    if (ticket.status === "baru" || payload.requireApproval === true) {
      const approvalUrl =
        params.inventoryAdminUrl ??
        `${params.adminUrl.replace(/\/admin\/tiket\/\d+$/, "")}/admin/inventaris?tab=loans&status=pending_approval`;
      lines.push(
        `• <b>Persetujuan:</b> <a href="${escapeTelegramHtml(approvalUrl)}">Buka Admin &gt; Inventaris (Menunggu Persetujuan)</a>`,
      );
    }
    lines.push("");
  }

  const bodyHtml = lines.join("\n").trim();
  const footerHtml = `🔎 <b>Lacak publik:</b> ${escapeTelegramHtml(trackingUrl)}`;
  return truncateTelegramHtmlSafely(bodyHtml, TELEGRAM_SAFE_HTML_LIMIT, footerHtml);
}

export function formatStatusCommandReplyHtml(params: {
  ticket: PublicTicketView;
  trackingUrl: string;
}): string {
  const { ticket, trackingUrl } = params;
  const latestEvent = ticket.events[ticket.events.length - 1];
  const lines = [
    `<b>[${escapeTelegramHtml(ticket.code)}] ${escapeTelegramHtml(ticket.title)}</b>`,
    `Status: <b>${escapeTelegramHtml(STATUS_BADGE_TEXT[ticket.status])}</b>`,
  ];

  if (ticket.department) {
    lines.push(`Departemen: ${escapeTelegramHtml(ticket.department)}`);
  }
  if (ticket.dueDate) {
    lines.push(`Batas tanggal: ${escapeTelegramHtml(formatHumanDateId(ticket.dueDate))}`);
  }
  lines.push(
    `Penangani: ${
      ticket.assignedName
        ? `<b>${escapeTelegramHtml(ticket.assignedName)}</b>`
        : "<i>Belum diambil pengurus</i>"
    }`,
  );

  if (latestEvent?.note) {
    lines.push("");
    lines.push(`Catatan terakhir: ${escapeTelegramHtml(truncateText(latestEvent.note, 220))}`);
  }

  lines.push("");
  lines.push(`🔎 ${escapeTelegramHtml(trackingUrl)}`);
  return lines.join("\n");
}

export function formatHelpCommandReplyHtml(): string {
  return [
    "<b>Bot Portal E-BIO PENS</b>",
    "",
    "<b>Perintah tersedia:</b>",
    "• <code>/status SRT-0001-k7m2x9q4</code> — Cek status dan penangani tiket menggunakan kode lacak lengkap.",
    "• <code>/id</code> — Tampilkan Chat ID grup &amp; Thread ID topik ini untuk pengaturan Admin Panel.",
    "• <code>/bantuan</code> — Tampilkan panduan ini.",
    "",
    "<b>Tombol di pesan tiket:</b>",
    "• <b>Ambil</b> — Menandai tiket sedang kamu kerjakan (status jadi <i>Diproses</i>).",
    "• <b>Selesai</b> — Menandai tiket sudah tuntas (status jadi <i>Selesai</i>).",
    "• <b>Buka di Admin</b> — Membuka Portal Admin E-BIO.",
  ].join("\n");
}

export function formatIdCommandReplyHtml(params: {
  chatId: number;
  chatTitle?: string;
  threadId?: number;
}): string {
  const lines = [
    "<b>Identitas Grup &amp; Topik Telegram</b>",
    "",
    ...(params.chatTitle ? [`Grup: <b>${escapeTelegramHtml(params.chatTitle)}</b>`] : []),
    `Chat ID: <code>${params.chatId}</code>`,
    `Thread ID (Topik): <code>${params.threadId ?? "(kosong — topik Umum/General)"}</code>`,
    "",
    "Salin angka di atas ke halaman <b>Admin Panel → Telegram</b> untuk layanan yang sesuai.",
  ];
  return lines.join("\n");
}
