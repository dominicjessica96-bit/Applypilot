import os from "node:os";
import path from "node:path";

import { z } from "zod";

import { resolveStorageProvider } from "@/lib/storage/provider";

/**
 * Server-side environment. Never import this module from a Client Component.
 *
 * The app runs in two database modes:
 *  - DATABASE_URL set  -> node-postgres (Neon in production)
 *  - DATABASE_URL unset -> embedded PGlite in local app data (zero install)
 */
const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z.string().min(1).optional(),
  PGLITE_PATH: z.string().min(1).optional(),

  BETTER_AUTH_SECRET: z.string().min(32).optional(),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:3000"),
  NEXT_PUBLIC_APP_URL: z.string().url().optional(),

  RESEND_API_KEY: z.string().min(1).optional(),
  BREVO_API_KEY: z.string().min(1).optional(),
  EMAIL_FROM: z.string().min(1).default("ApplyPilot <onboarding@resend.dev>"),

  BLOB_READ_WRITE_TOKEN: z.string().min(1).optional(),

  // Storage provider selection. Explicit `STORAGE_PROVIDER` is recommended
  // when more than one provider's credentials are present.
  STORAGE_PROVIDER: z.string().optional(),
  NETLIFY_BLOBS_CONTEXT: z.string().optional(),
  NETLIFY_SITE_ID: z.string().optional(),
  NETLIFY_AUTH_TOKEN: z.string().optional(),
  NETLIFY: z.string().optional(),
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  R2_ENDPOINT: z.string().optional(),
  R2_REGION: z.string().optional(),

  /** Bearer token sent by Vercel Cron or the Netlify scheduled functions. */
  CRON_SECRET: z.string().min(16).optional(),

  /** Comma-separated emails allowed to open /admin/metrics. */
  ADMIN_EMAILS: z.string().optional(),
  /** Bearer token for automated access to /api/admin/metrics. */
  ADMIN_SECRET: z.string().min(16).optional(),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const details = parsed.error.issues
    .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
    .join("; ");
  throw new Error(`Invalid environment configuration: ${details}`);
}

const raw = parsed.data;

export const env = {
  ...raw,
  isProduction: raw.NODE_ENV === "production",
  isTest: raw.NODE_ENV === "test",
  appUrl: raw.NEXT_PUBLIC_APP_URL ?? raw.BETTER_AUTH_URL,
};

/** Local-only fallback. Production refuses to start without a real secret. */
const DEVELOPMENT_SECRET =
  "applypilot-development-only-secret-do-not-use-in-production";

export const authSecret = raw.BETTER_AUTH_SECRET ?? DEVELOPMENT_SECRET;

export const isEmailConfigured = Boolean(
  raw.RESEND_API_KEY ?? raw.BREVO_API_KEY,
);

export const isStorageConfigured = resolveStorageProvider() !== null;

export const adminEmails = (raw.ADMIN_EMAILS ?? "")
  .split(",")
  .map((value) => value.trim().toLowerCase())
  .filter(Boolean);

export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return adminEmails.includes(email.trim().toLowerCase());
}

export const adminSecret = raw.ADMIN_SECRET;

export function defaultPglitePath(): string {
  if (raw.PGLITE_PATH) return raw.PGLITE_PATH;

  if (process.platform === "win32") {
    return path.join(
      process.env.LOCALAPPDATA ?? os.homedir(),
      "ApplyPilot",
      "pglite",
    );
  }

  return path.join(process.cwd(), ".data", "pglite");
}

/**
 * Called once when the Node server starts (src/instrumentation.ts).
 * A missing auth secret in production is a security failure, not a warning.
 */
export function assertProductionConfig(): void {
  if (!env.isProduction) return;

  if (!raw.BETTER_AUTH_SECRET || raw.BETTER_AUTH_SECRET.length < 32) {
    throw new Error(
      "BETTER_AUTH_SECRET must be set to at least 32 characters in production. Generate one with: openssl rand -base64 32",
    );
  }
}
