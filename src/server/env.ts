import "server-only";
import { z } from "zod";

/**
 * Server environment, validated once on first access.
 * Only DATABASE_URL is strictly required; integrations degrade gracefully
 * (and say so in the UI) when their keys are absent.
 */
const schema = z.object({
  DATABASE_URL: z.string().url(),
  /**
   * Optional: the restricted database account the app runs as (no BYPASSRLS), so the database's
   * row-level security is a real second wall between churches. DATABASE_URL (or
   * DATABASE_URL_UNPOOLED) stays the owner, used only by migrations at deploy time.
   */
  APP_DATABASE_URL: z.string().url().optional(),
  DATABASE_POOL_MAX: z.coerce.number().int().positive().default(10),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  /** Public website address for SEO (src/lib/site.ts reads it directly; validated here so a typo fails loudly). */
  NEXT_PUBLIC_SITE_URL: z.union([z.literal(""), z.string().url()]).optional(),
  /** 32-byte key (base64) used to encrypt integration credentials at rest. */
  ENCRYPTION_KEY: z.string().min(40).optional(),
  /** Shared secret for the scheduled job endpoint (/api/cron). */
  CRON_SECRET: z.string().min(16).optional(),
  RESEND_API_KEY: z.string().optional(),
  /** Sender shown on emails. Defaults to the SMTP account (e.g. "KOIN <you@gmail.com>"). */
  EMAIL_FROM: z.string().optional(),
  /** Any SMTP server. For Gmail: smtp.gmail.com, port 465, your address and a Google App Password. */
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional(),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  /** Shortcut for Gmail: set these two instead of the SMTP_* variables. */
  GMAIL_USER: z.string().optional(),
  GMAIL_APP_PASSWORD: z.string().optional(),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().optional(),
  /** Meta app secret: when set, webhook calls must carry a valid X-Hub-Signature-256. */
  WHATSAPP_APP_SECRET: z.string().optional(),
  /** Paystack secret key (sk_live_… or sk_test_…). Without it, paid plans can't be bought online. */
  PAYSTACK_SECRET_KEY: z.string().optional(),
  /**
   * File storage: any S3-compatible bucket (Cloudflare R2, AWS S3, Backblaze B2…). When all four are set,
   * uploads go there and files already in the database are moved across. Without them, files stay in Postgres.
   */
  STORAGE_ENDPOINT: z.url().optional(),
  STORAGE_BUCKET: z.string().optional(),
  STORAGE_ACCESS_KEY_ID: z.string().optional(),
  STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
  /** Usually "auto" for Cloudflare R2; the bucket's region for AWS. */
  STORAGE_REGION: z.string().default("auto"),
  /** Comma-separated emails of KOIN staff who can create pilot links at /platform. */
  PLATFORM_ADMIN_EMAILS: z.string().optional(),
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
