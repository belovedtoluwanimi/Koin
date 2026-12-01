import "server-only";
import { z } from "zod";

/**
 * Server environment, validated once on first access.
 * Only DATABASE_URL is strictly required; integrations degrade gracefully
 * (and say so in the UI) when their keys are absent.
 */
const schema = z.object({
  DATABASE_URL: z.string().url(),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  /** 32-byte key (base64) used to encrypt integration credentials at rest. */
  ENCRYPTION_KEY: z.string().min(40).optional(),
  /** Shared secret for the scheduled job endpoint (/api/cron). */
  CRON_SECRET: z.string().min(16).optional(),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("KOIN <no-reply@koin.app>"),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().optional(),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export type Env = z.infer<typeof schema>;
let cached: Env | undefined;

export function env(): Env {
  if (!cached) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const fields = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
      throw new Error(`Invalid server environment: ${fields}. See .env.example.`);
    }
    cached = parsed.data;
  }
  return cached;
}
