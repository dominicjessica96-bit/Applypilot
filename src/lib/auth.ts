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

export const auth = betterAuth({
  appName: "ApplyPilot",
  baseURL: env.BETTER_AUTH_URL,
  secret: authSecret,
  trustedOrigins: [env.appUrl],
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
