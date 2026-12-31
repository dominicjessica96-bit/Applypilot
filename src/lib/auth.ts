import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";

import { db, schema } from "@/lib/db";
import {
  sendPasswordResetEmail,
  sendVerificationEmail,
} from "@/lib/email/auth-emails";
import { authSecret, env } from "@/lib/env";
import { getProfile } from "@/lib/repositories/profiles";
import { authIpAddressHeaders } from "@/lib/security/client-ip";

const trustedOrigins = Array.from(
  new Set([env.appUrl, env.BETTER_AUTH_URL].filter(Boolean)),
);

export const auth = betterAuth({
  appName: "ApplyPilot",
  baseURL: env.BETTER_AUTH_URL,
  secret: authSecret,
  trustedOrigins,
  rateLimit: {
    enabled: true,
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/sign-up/email": { window: 600, max: 5 },
      "/request-password-reset": { window: 900, max: 3 },
      "/send-verification-email": { window: 900, max: 3 },
      "/reset-password": { window: 900, max: 5 },
    },
  },
  advanced: {
    ipAddress: {
      ipAddressHeaders: authIpAddressHeaders(),
    },
    useSecureCookies: env.isProduction,
    defaultCookieAttributes: {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: "lax",
      path: "/",
    },
  },
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
    transaction: true,
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: 60 * 30,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => {
      await sendPasswordResetEmail({
        to: user.email,
        name: user.name,
        url,
      });
    },
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 15,
    sendVerificationEmail: async ({ user, url }) => {
      await sendVerificationEmail({
        to: user.email,
        name: user.name,
        url,
      });
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 7,
    updateAge: 60 * 60 * 24,
  },
  databaseHooks: {
    session: {
      create: {
        // A soft-deleted account must not be able to obtain a new session,
        // even by calling the auth API directly.
        before: async (session) => {
          const profile = await getProfile(session.userId);

          if (profile?.deletedAt) {
            throw new APIError("FORBIDDEN", {
              message: "This account is closed and scheduled for deletion.",
            });
          }
        },
      },
    },
  },
  // Must be the last plugin so cookies set inside server actions are persisted.
  plugins: [nextCookies()],
});

export type AuthSession = typeof auth.$Infer.Session;
