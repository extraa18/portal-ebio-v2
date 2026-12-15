import { z } from "zod";
import { isWeakOrPlaceholderSecret } from "./secrets";

const publicEnvSchema = z.object({
  NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:3000"),
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: z.string().min(1),
});

export const serverEnvSchema = publicEnvSchema.extend({
  DATABASE_URL: z.string().min(1),
  DIRECT_URL: z.string().min(1).optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  IP_HASH_SALT: z
    .string()
    .min(16)
    .refine((v) => !isWeakOrPlaceholderSecret(v), {
      message: "IP_HASH_SALT tidak boleh memakai nilai placeholder.",
    }),
  CRON_SECRET: z
    .string()
    .min(16)
    .refine((v) => !isWeakOrPlaceholderSecret(v), {
      message: "CRON_SECRET tidak boleh memakai nilai placeholder.",
    }),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().optional(),
  TELEGRAM_GROUP_PACE_PER_MINUTE: z.string().optional(),
  HEALTHCHECK_RETENTION_PING_URL: z.string().optional(),
  HEALTHCHECK_OVERDUE_PING_URL: z.string().optional(),
  RETENTION_DRY_RUN_ONLY: z.string().optional(),
  GLOBAL_TICKETS_PER_HOUR_LIMIT: z.string().optional(),
  GLOBAL_UPLOADS_PER_HOUR_LIMIT: z.string().optional(),
  GLOBAL_SHORTENER_PER_HOUR_LIMIT: z.string().optional(),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

/**
 * Lazily validates public environment variables.
 * Safe to import at build time without throwing before .env.local is configured.
 */
export function getPublicEnv(): PublicEnv {
  return publicEnvSchema.parse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  });
}

/**
 * Lazily validates server-only environment variables.
 * Must only be called from Server Components, Route Handlers, Server Actions, or CLI scripts.
 */
export function getServerEnv(): ServerEnv {
  if (typeof window !== "undefined") {
    throw new Error("getServerEnv() must never be invoked in the browser.");
  }

  return serverEnvSchema.parse(process.env);
}
