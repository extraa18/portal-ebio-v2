import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { getPgErrorCode } from "@/db/errors";
import { ticketCounters, ticketEvents, tickets, type TicketRow } from "@/db/schema";
import { getSettingValue } from "@/lib/settings";
import { logSafeError } from "@/lib/safe-log";
import { isValidCalendarDate } from "@/lib/date-utils";
import { getServiceFormConfig } from "@/modules/forms/registry";
import type { DynamicOptionsMap, FormOptionItem, ServiceFormConfig } from "@/modules/forms/types";
import { extractPublicSummaryFields } from "@/modules/forms/validators";
import { SERVICE_PREFIX_MAP, type ServiceType, type TicketStatus } from "@/types";
import { enqueueNewTicketTelegramNotification } from "@/modules/telegram/queue";
import {
  buildWhatsAppLink,
  formatHumanDateId,
  formatWhatsAppMessage,
  type WhatsAppLinkPayload,
} from "./message-template";
import {
  buildPublicTrackingPath,
  constantTimeTokenEqual,
  formatPublicTrackingCode,
  generatePublicTrackingToken,
  parsePublicTrackingSlug,
} from "./tracking-token";

export interface ServiceContactSetting {
  name: string;
  whatsapp: string;
  label: string;
}

/**
 * Loads all active dynamic option lists referenced by a `ServiceFormConfig` from `public.settings`.
 */
export async function getDynamicOptionsForForm(
  config: ServiceFormConfig,
): Promise<DynamicOptionsMap> {
  const keys = [
    ...new Set(
      config.fields.map((f) => f.dynamicOptionsKey).filter((k): k is string => Boolean(k)),
    ),
  ];

  const entries = await Promise.all(
    keys.map(async (key) => {
      const raw = await getSettingValue<FormOptionItem[]>(key, []);
      const activeItems = Array.isArray(raw)
        ? raw.filter((item) => item && item.active !== false && item.value && item.label)
        : [];
      return [key, activeItems] as const;
    }),
  );

  return Object.fromEntries(entries);
}

export async function getServiceContact(service: ServiceType): Promise<ServiceContactSetting> {
  const contacts = await getSettingValue<Record<string, ServiceContactSetting>>(
    "service_contacts",
    {},
  );
  return (
    contacts[service] ?? {
      name: "Pengurus E-BIO",
      whatsapp: "",
      label: "CP Layanan",
    }
  );
}

export async function getServiceMessageIntro(service: ServiceType): Promise<string | undefined> {
  const templates = await getSettingValue<Record<string, { intro?: string }>>(
    "message_templates",
    {},
  );
  return templates[service]?.intro;
}

export function formatTicketCode(prefix: string, seqNumber: number): string {
  return `${prefix}-${String(seqNumber).padStart(4, "0")}`;
}

export interface CreateServiceTicketResult {
  ticket: {
    id: number;
    code: string;
    service: ServiceType;
    status: TicketStatus;
    title: string;
    department: string | null;
    dueDate: string | null;
    createdAt: string;
  };
  publicTrackingCode: string;
  trackingPath: string;
  trackingUrl: string;
  cpName: string;
  whatsapp: WhatsAppLinkPayload;
  telegramNotificationId?: number;
}

/**
 * Atomically generates a race-safe sequential ticket code (`SRT-0001`, etc.),
 * inserts the ticket + initial neutral-actor event inside a single Postgres transaction,
 * and constructs the formatted WhatsApp confirmation payload.
 */
export async function createServiceTicket(params: {
  config: ServiceFormConfig;
  validatedData: Record<string, unknown>;
  origin: string;
}): Promise<CreateServiceTicketResult> {
  const { config, validatedData, origin } = params;
  const db = getDb();
  const prefix = SERVICE_PREFIX_MAP[config.service];

  const createdTicket: TicketRow = await db.transaction(async (tx) => {
    // Atomic row-level lock increment on `ticket_counters` prevents race conditions
    const [counter] = await tx
      .insert(ticketCounters)
      .values({
        service: config.service,
        prefix,
        lastNumber: 1,
      })
      .onConflictDoUpdate({
        target: ticketCounters.service,
        set: {
          lastNumber: sql`${ticketCounters.lastNumber} + 1`,
          updatedAt: sql`now()`,
        },
      })
      .returning({
        prefix: ticketCounters.prefix,
        lastNumber: ticketCounters.lastNumber,
      });

    if (!counter) {
      throw new Error("Failed to increment ticket counter.");
    }

    const code = formatTicketCode(counter.prefix, counter.lastNumber);
    const title = String(validatedData[config.titleField] ?? config.title).trim();
    const department = config.departmentField
      ? String(validatedData[config.departmentField] ?? "").trim() || null
      : null;
    const dueDate = config.dueDateField
      ? String(validatedData[config.dueDateField] ?? "").trim() || null
      : null;
    const requesterName = String(validatedData[config.requesterNameField] ?? "").trim() || null;
    const requesterContact =
      String(validatedData[config.requesterContactField] ?? "").trim() || null;

    let ticket: TicketRow | undefined;
    for (let attempt = 0; attempt < 5; attempt++) {
      const publicToken = generatePublicTrackingToken();
      try {
        const [inserted] = await tx.transaction(async (sp) =>
          sp
            .insert(tickets)
            .values({
              code,
              publicToken,
              service: config.service,
              status: "baru",
              title,
              department,
              payload: validatedData,
              requesterName,
              requesterContact,
              dueDate,
            })
            .returning(),
        );
        ticket = inserted;
        break;
      } catch (err) {
        if (getPgErrorCode(err) === "23505" && attempt < 4) {
          continue;
        }
        throw err;
      }
    }

    if (!ticket) {
      throw new Error("Failed to insert ticket row.");
    }

    // Strict DEC-009 compliance: always use neutral actorName "Peminta" for requester events
    await tx.insert(ticketEvents).values({
      ticketId: ticket.id,
      type: "created",
      toStatus: "baru",
      actorType: "requester",
      actorName: "Peminta",
      note: `Pengajuan ${config.title.toLowerCase()} diterima dan masuk antrean ${config.unit}.`,
      isPublic: true,
    });

    return ticket;
  });

  const cleanOrigin = origin.replace(/\/$/, "");
  const publicTrackingCode = formatPublicTrackingCode(
    createdTicket.code,
    createdTicket.publicToken,
  );
  const trackingPath = buildPublicTrackingPath(createdTicket.code, createdTicket.publicToken);
  const trackingUrl = `${cleanOrigin}${trackingPath}`;

  const [contact, intro] = await Promise.all([
    getServiceContact(config.service),
    getServiceMessageIntro(config.service),
  ]);

  const { fullMessage, compactMessage } = formatWhatsAppMessage({
    config,
    code: createdTicket.code,
    payload: validatedData,
    trackingUrl,
    intro,
  });

  const whatsapp = buildWhatsAppLink({
    cpWhatsapp: contact.whatsapp,
    fullMessage,
    compactMessage,
  });

  // Enqueue Telegram outbox row without ever failing the ticket submission (PRD 4.4)
  let telegramNotificationId: number | undefined;
  try {
    const queued = await enqueueNewTicketTelegramNotification({
      ticket: createdTicket,
      origin: cleanOrigin,
    });
    if (queued.enqueued) {
      telegramNotificationId = queued.notificationId;
    }
  } catch (err) {
    logSafeError("[createServiceTicket] Failed to enqueue Telegram notification:", err);
  }

  return {
    ticket: {
      id: createdTicket.id,
      code: createdTicket.code,
      service: createdTicket.service,
      status: createdTicket.status,
      title: createdTicket.title,
      department: createdTicket.department,
      dueDate: createdTicket.dueDate,
      createdAt: createdTicket.createdAt.toISOString(),
    },
    publicTrackingCode,
    trackingPath,
    trackingUrl,
    cpName: contact.name,
    whatsapp,
    telegramNotificationId,
  };
}

export interface PublicTicketView {
  code: string;
  publicTrackingCode: string;
  service: ServiceType;
  status: TicketStatus;
  title: string;
  department: string | null;
  dueDate: string | null;
  assignedName: string | null;
  createdAt: Date;
  updatedAt: Date;
  publicHighlights: Array<{ label: string; value: string }>;
  events: Array<{
    id: number;
    type: string;
    fromStatus: TicketStatus | null;
    toStatus: TicketStatus | null;
    actorName: string;
    note: string | null;
    createdAt: Date;
  }>;
}

/**
 * Lightweight indexed existence check for `src/proxy.ts` `/lacak/[kode]` routing (F-15).
 * Probes `tickets_public_token_uidx` first so existing-code + wrong-token and non-existent-code
 * take the exact same B-tree path with zero timing oracle.
 */
export async function doesPublicTrackingTicketExist(rawSlug: string): Promise<boolean> {
  const parsed = parsePublicTrackingSlug(rawSlug);
  if (!parsed) return false;

  const db = getDb();
  const [row] = await db
    .select({ publicToken: tickets.publicToken })
    .from(tickets)
    .where(and(eq(tickets.publicToken, parsed.token), eq(tickets.code, parsed.code)))
    .limit(1);

  if (!row) return false;
  return constantTimeTokenEqual(row.publicToken, parsed.token);
}

/**
 * Fetches a privacy-safe public view of a ticket for `/lacak/[kode]-[token]` (DEC-024 / F-15).
 * Rejects bare short codes (`SRT-0001`), never returns `requesterName`, `requesterContact`,
 * PII payload fields, or internal admin notes (`isPublic = false`).
 */
export async function getPublicTicketByTrackingCode(
  rawSlug: string,
): Promise<PublicTicketView | null> {
  const parsed = parsePublicTrackingSlug(rawSlug);
  if (!parsed) return null;

  const db = getDb();
  const [ticket] = await db
    .select({
      id: tickets.id,
      code: tickets.code,
      publicToken: tickets.publicToken,
      service: tickets.service,
      status: tickets.status,
      title: tickets.title,
      department: tickets.department,
      dueDate: tickets.dueDate,
      assignedName: tickets.assignedName,
      payload: tickets.payload,
      createdAt: tickets.createdAt,
      updatedAt: tickets.updatedAt,
    })
    .from(tickets)
    .where(and(eq(tickets.publicToken, parsed.token), eq(tickets.code, parsed.code)))
    .limit(1);

  if (!ticket || !constantTimeTokenEqual(ticket.publicToken, parsed.token)) {
    return null;
  }

  const publicEvents = await db
    .select({
      id: ticketEvents.id,
      type: ticketEvents.type,
      fromStatus: ticketEvents.fromStatus,
      toStatus: ticketEvents.toStatus,
      actorName: ticketEvents.actorName,
      note: ticketEvents.note,
      createdAt: ticketEvents.createdAt,
    })
    .from(ticketEvents)
    .where(and(eq(ticketEvents.ticketId, ticket.id), eq(ticketEvents.isPublic, true)))
    .orderBy(asc(ticketEvents.createdAt));

  // Extract ONLY explicitly whitelisted non-PII highlights
  let publicHighlights: Array<{ label: string; value: string }> = [];
  if (ticket.service === "inventaris") {
    const rawPayload = (ticket.payload ?? {}) as Record<string, unknown>;
    const borrowDate = typeof rawPayload.borrowDate === "string" ? rawPayload.borrowDate : "";
    const dueDateStr = typeof rawPayload.dueDate === "string" ? rawPayload.dueDate : "";
    if (borrowDate && dueDateStr) {
      publicHighlights.push({
        label: "Rentang Pinjam",
        value: `${formatHumanDateId(borrowDate)} – ${formatHumanDateId(dueDateStr)}`,
      });
    }
    if (Array.isArray(rawPayload.items)) {
      const itemLabels = rawPayload.items
        .map((it) => {
          const rec = it as { itemName?: unknown; qty?: unknown };
          return rec.itemName ? `${String(rec.itemName)} (${Number(rec.qty ?? 1)}x)` : "";
        })
        .filter(Boolean);
      if (itemLabels.length > 0) {
        publicHighlights.push({ label: "Barang Dipinjam", value: itemLabels.join(", ") });
      }
    }
  } else {
    const config = getServiceFormConfig(ticket.service);
    if (config) {
      publicHighlights = extractPublicSummaryFields(config, ticket.payload ?? {}).map((item) => ({
        label: item.label,
        value: isValidCalendarDate(item.value) ? formatHumanDateId(item.value) : item.value,
      }));
    }
  }

  return {
    code: ticket.code,
    publicTrackingCode: formatPublicTrackingCode(ticket.code, ticket.publicToken),
    service: ticket.service,
    status: ticket.status,
    title: ticket.title,
    department: ticket.department,
    dueDate: ticket.dueDate,
    assignedName: ticket.assignedName,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
    publicHighlights,
    events: publicEvents,
  };
}
