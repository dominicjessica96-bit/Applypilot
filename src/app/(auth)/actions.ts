"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";

import { auth } from "@/lib/auth";
import { env } from "@/lib/env";
import { recordAuditEvent } from "@/lib/repositories/audit";
import {
  ensureProfile,
  getProfile,
  softDeleteProfile,
} from "@/lib/repositories/profiles";
import { rateLimit } from "@/lib/security/rate-limit";
import { requestContextFrom } from "@/lib/security/request";
import { requireSession } from "@/lib/session";

import type { AuthActionState } from "./action-state";

const emailField = z
  .string()
  .trim()
  .toLowerCase()
  .min(1, "Enter your email address.")
  .email("Enter a valid email address.");

const passwordField = z
  .string()
  .min(8, "Use at least 8 characters.")
  .max(128, "Use 128 characters or fewer.");

const signUpSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(120, "Use 120 characters or fewer."),
  email: emailField,
  password: passwordField,
  consent: z
    .string()
    .refine(
      (value) => value === "on",
      "Agree to the privacy notice to continue.",
    ),
});

const signInSchema = z.object({
  email: emailField,
  password: z.string().min(1, "Enter your password."),
  rememberMe: z.string().optional(),
  next: z.string().optional(),
});

const emailOnlySchema = z.object({ email: emailField });

const resetSchema = z
  .object({
    token: z.string().min(1, "This reset link is missing its token."),
    password: passwordField,
    confirmPassword: z.string().min(1, "Repeat your new password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "The two passwords do not match.",
  });

function fields(error: z.ZodError): Record<string, string[] | undefined> {
  return error.flatten().fieldErrors;
}

function friendlyAuthError(error: unknown): string {
  const message =
    error &&
    typeof error === "object" &&
    "body" in error &&
    error.body &&
    typeof error.body === "object" &&
    "message" in error.body &&
    typeof error.body.message === "string"
      ? error.body.message
      : error instanceof Error
        ? error.message
        : "";

  const lower = message.toLowerCase();

  if (lower.includes("not verified")) {
    return "Verify your email before signing in. Use the resend link below if you need a new one.";
  }

  if (lower.includes("invalid email or password")) {
    return "That email and password do not match. Try again or reset your password.";
  }

  if (lower.includes("already exists")) {
    return "An account with this email already exists. Sign in instead, or reset your password.";
  }

  if (lower.includes("closed") || lower.includes("scheduled for deletion")) {
    return "This account is closed and scheduled for deletion. Contact privacy@applypilot.app if you need help.";
  }

  if (lower.includes("rate limit") || lower.includes("too many")) {
    return "Too many attempts. Wait a minute and try again.";
  }

  return "We could not complete that request. Nothing was changed. Try again.";
}

function safeNext(value: string | undefined): string {
  if (!value) return "/dashboard";
  if (!value.startsWith("/") || value.startsWith("//")) return "/dashboard";
  return value;
}

export async function signUpAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = signUpSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
    consent: formData.get("consent"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Check the highlighted fields.",
      fieldErrors: fields(parsed.error),
    };
  }

  const requestHeaders = await headers();
  const context = requestContextFrom(requestHeaders);
  const limit = rateLimit({
    key: `${context.ip}:sign-up`,
    limit: 5,
    windowMs: 10 * 60_000,
  });

  if (!limit.ok) {
    return {
      status: "error",
      message: "Too many sign-up attempts from this network. Try again later.",
    };
  }

  try {
    const result = await auth.api.signUpEmail({
      body: {
        name: parsed.data.name,
        email: parsed.data.email,
        password: parsed.data.password,
        callbackURL: `${env.appUrl}/dashboard`,
      },
      headers: requestHeaders,
    });

    await ensureProfile(result.user.id, {
      fullName: parsed.data.name,
      consentedAt: new Date(),
    });

    await recordAuditEvent({
      userId: result.user.id,
      action: "auth.sign_up",
      requestId: context.requestId,
      metadata: { emailVerified: false },
    });

    return {
      status: "success",
      message:
        "Check your email for a verification link. It expires in 15 minutes.",
    };
  } catch (error) {
    return { status: "error", message: friendlyAuthError(error) };
  }
}

export async function signInAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = signInSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    rememberMe: formData.get("rememberMe") ?? undefined,
    next: formData.get("next") ?? undefined,
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Check the highlighted fields.",
      fieldErrors: fields(parsed.error),
    };
  }

  const requestHeaders = await headers();
  const context = requestContextFrom(requestHeaders);
  const limit = rateLimit({
    key: `${context.ip}:sign-in`,
    limit: 10,
    windowMs: 60_000,
  });

  if (!limit.ok) {
    return {
      status: "error",
      message: "Too many attempts. Wait a minute and try again.",
    };
  }

  try {
    const result = await auth.api.signInEmail({
      body: {
        email: parsed.data.email,
        password: parsed.data.password,
        rememberMe: parsed.data.rememberMe === "on",
      },
      headers: requestHeaders,
    });

    const profile = await getProfile(result.user.id);

    // A deleted account is closed immediately, even before the purge runs.
    if (profile?.deletedAt) {
      await auth.api.revokeSessions({ headers: requestHeaders });

      return {
        status: "error",
        message:
          "This account is closed and scheduled for deletion. Contact privacy@applypilot.app if you need help.",
      };
    }

    await recordAuditEvent({
      userId: result.user.id,
      action: "auth.sign_in",
      requestId: context.requestId,
    });
  } catch (error) {
    return { status: "error", message: friendlyAuthError(error) };
  }

  redirect(safeNext(parsed.data.next));
}

export async function resendVerificationAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = emailOnlySchema.safeParse({ email: formData.get("email") });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Enter the email address you signed up with.",
      fieldErrors: fields(parsed.error),
    };
  }

  const requestHeaders = await headers();
  const context = requestContextFrom(requestHeaders);
  const limit = rateLimit({
    key: `${context.ip}:resend-verification`,
    limit: 3,
    windowMs: 15 * 60_000,
  });

  if (!limit.ok) {
    return {
      status: "error",
      message: "Too many requests. Wait a few minutes before trying again.",
    };
  }

  try {
    await auth.api.sendVerificationEmail({
      body: {
        email: parsed.data.email,
        callbackURL: `${env.appUrl}/dashboard`,
      },
      headers: requestHeaders,
    });
  } catch {
    // Never reveal whether an address has an account.
  }

  return {
    status: "success",
    message:
      "If that address has an unverified account, a new link is on its way.",
  };
}

export async function requestPasswordResetAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = emailOnlySchema.safeParse({ email: formData.get("email") });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Enter your email address.",
      fieldErrors: fields(parsed.error),
    };
  }

  const requestHeaders = await headers();
  const context = requestContextFrom(requestHeaders);
  const limit = rateLimit({
    key: `${context.ip}:password-reset`,
    limit: 3,
    windowMs: 15 * 60_000,
  });

  if (!limit.ok) {
    return {
      status: "error",
      message: "Too many requests. Wait a few minutes before trying again.",
    };
  }

  try {
    await auth.api.requestPasswordReset({
      body: {
        email: parsed.data.email,
        redirectTo: `${env.appUrl}/reset/confirm`,
      },
      headers: requestHeaders,
    });
  } catch {
    // Never reveal whether an address has an account.
  }

  return {
    status: "success",
    message:
      "If that address has an account, a reset link is on its way. It expires in 30 minutes.",
  };
}

export async function resetPasswordAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const parsed = resetSchema.safeParse({
    token: formData.get("token"),
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Check the highlighted fields.",
      fieldErrors: fields(parsed.error),
    };
  }

  try {
    await auth.api.resetPassword({
      body: {
        newPassword: parsed.data.password,
        token: parsed.data.token,
      },
      headers: await headers(),
    });
  } catch {
    return {
      status: "error",
      message:
        "This reset link is invalid or has expired. Request a new one from the reset page.",
    };
  }

  redirect("/sign-in?reset=1");
}

export async function signOutAction(): Promise<void> {
  await auth.api.signOut({ headers: await headers() });
  redirect("/");
}

export async function deleteAccountAction(
  _previous: AuthActionState,
  formData: FormData,
): Promise<AuthActionState> {
  const { user } = await requireSession();

  if (formData.get("confirm") !== "DELETE") {
    return {
      status: "error",
      message: "Type DELETE in capitals to confirm.",
    };
  }

  const requestHeaders = await headers();
  const context = requestContextFrom(requestHeaders);

  await softDeleteProfile(user.id);

  await recordAuditEvent({
    userId: user.id,
    action: "account.delete_requested",
    recordType: "profile",
    recordId: user.id,
    requestId: context.requestId,
  });

  await auth.api.revokeSessions({ headers: requestHeaders });

  redirect("/?deleted=1");
}
