import { relations } from "drizzle-orm";
import {
  admins,
  inventoryItems,
  linkClicks,
  linkDailyStats,
  links,
  loanItems,
  loans,
  settings,
  telegramNotifications,
  ticketEvents,
  tickets,
} from "./schema";

export const adminsRelations = relations(admins, ({ many }) => ({
  assignedTickets: many(tickets),
  ticketEvents: many(ticketEvents),
  createdLinks: many(links),
  updatedSettings: many(settings),
}));

export const settingsRelations = relations(settings, ({ one }) => ({
  updatedByAdmin: one(admins, {
    fields: [settings.updatedBy],
    references: [admins.id],
  }),
}));

export const ticketsRelations = relations(tickets, ({ one, many }) => ({
  assignee: one(admins, {
    fields: [tickets.assignedTo],
    references: [admins.id],
  }),
  events: many(ticketEvents),
  telegramNotifications: many(telegramNotifications),
  loan: one(loans, {
    fields: [tickets.id],
    references: [loans.ticketId],
  }),
}));

export const ticketEventsRelations = relations(ticketEvents, ({ one }) => ({
  ticket: one(tickets, {
    fields: [ticketEvents.ticketId],
    references: [tickets.id],
  }),
  actorAdmin: one(admins, {
    fields: [ticketEvents.actorAdminId],
    references: [admins.id],
  }),
}));

export const telegramNotificationsRelations = relations(telegramNotifications, ({ one }) => ({
  ticket: one(tickets, {
    fields: [telegramNotifications.ticketId],
    references: [tickets.id],
  }),
}));

export const linksRelations = relations(links, ({ one, many }) => ({
  createdByAdmin: one(admins, {
    fields: [links.createdByAdminId],
    references: [admins.id],
  }),
  clicks: many(linkClicks),
  dailyStats: many(linkDailyStats),
}));

export const linkClicksRelations = relations(linkClicks, ({ one }) => ({
  link: one(links, {
    fields: [linkClicks.linkId],
    references: [links.id],
  }),
}));

export const linkDailyStatsRelations = relations(linkDailyStats, ({ one }) => ({
  link: one(links, {
    fields: [linkDailyStats.linkId],
    references: [links.id],
  }),
}));

export const inventoryItemsRelations = relations(inventoryItems, ({ many }) => ({
  loanItems: many(loanItems),
}));

export const loansRelations = relations(loans, ({ one, many }) => ({
  ticket: one(tickets, {
    fields: [loans.ticketId],
    references: [tickets.id],
  }),
  items: many(loanItems),
}));

export const loanItemsRelations = relations(loanItems, ({ one }) => ({
  loan: one(loans, {
    fields: [loanItems.loanId],
    references: [loans.id],
  }),
  item: one(inventoryItems, {
    fields: [loanItems.itemId],
    references: [inventoryItems.id],
  }),
}));
