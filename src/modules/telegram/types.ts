import { z } from "zod";
import type { ServiceType } from "@/types";

export interface TelegramRoutingEntry {
  chatId: string;
  threadId: number | null;
  enabled: boolean;
}

export type TelegramRoutingMap = Record<ServiceType, TelegramRoutingEntry>;

export const DEFAULT_TELEGRAM_ROUTING: TelegramRoutingMap = {
  surat: { chatId: "", threadId: null, enabled: false },
  desain: { chatId: "", threadId: null, enabled: false },
  konsul: { chatId: "", threadId: null, enabled: false },
  inventaris: { chatId: "", threadId: null, enabled: false },
};

export const telegramRoutingEntrySchema = z
  .object({
    chatId: z
      .string()
      .trim()
      .refine(
        (val) => val === "" || /^-?\d{5,20}$/.test(val),
        "Chat ID grup harus berupa angka (biasanya diawali -100...).",
      ),
    threadId: z.union([z.number().int().positive().max(2_147_483_647), z.null()]),
    enabled: z.boolean(),
  })
  .refine(
    (entry) => !entry.enabled || entry.chatId.length > 0,
    "Isi Chat ID grup terlebih dahulu sebelum mengaktifkan layanan ini.",
  );

export const telegramRoutingMapSchema = z.object({
  surat: telegramRoutingEntrySchema,
  desain: telegramRoutingEntrySchema,
  konsul: telegramRoutingEntrySchema,
  inventaris: telegramRoutingEntrySchema,
});

export interface TelegramInlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: TelegramInlineKeyboardButton[][];
}

export interface TelegramUser {
  id: number;
  is_bot?: boolean;
  first_name: string;
  last_name?: string;
  username?: string;
}

export interface TelegramChat {
  id: number;
  type: "private" | "group" | "supergroup" | "channel";
  title?: string;
  is_forum?: boolean;
}

export interface TelegramMessage {
  message_id: number;
  message_thread_id?: number;
  from?: TelegramUser;
  chat: TelegramChat;
  text?: string;
}

export interface TelegramCallbackQuery {
  id: string;
  from: TelegramUser;
  message?: TelegramMessage;
  data?: string;
}

export interface TelegramUpdate {
  update_id: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

export interface TelegramChatMember {
  status: "creator" | "administrator" | "member" | "restricted" | "left" | "kicked";
  user: TelegramUser;
}

export interface TelegramWebhookInfo {
  url: string;
  has_custom_certificate?: boolean;
  pending_update_count?: number;
  last_error_date?: number;
  last_error_message?: string;
}

export interface TelegramBotProfile {
  id: number;
  is_bot: boolean;
  first_name: string;
  username?: string;
}
