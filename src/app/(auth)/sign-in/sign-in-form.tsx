"use client";

import Link from "next/link";
import { useActionState } from "react";
import { ArrowRight } from "lucide-react";

import { signInAction } from "@/app/(auth)/actions";
import { initialAuthState } from "@/app/(auth)/action-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input } from "@/components/ui/field";

export function SignInForm({
  next,
  reset,
  deleted,
}: {
  next?: string;
  reset?: boolean;
  deleted?: boolean;
}) {
  const [state, formAction, pending] = useActionState(
    signInAction,
    initialAuthState,
  );

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {reset ? (
        <Alert tone="success" title="Password changed">
          Sign in with your new password. Other sessions were signed out.
        </Alert>
      ) : null}

      {deleted ? (
        <Alert tone="info" title="Deletion requested">
          Your workspace is closed and your sessions were revoked. Your data
          will be permanently removed within 24 hours.
        </Alert>
      ) : null}

      {state.status === "error" && state.message ? (
        <Alert tone="danger" title="We could not sign you in">
          {state.message}
          {state.message.includes("Verify your email") ? (
            <>
              {" "}
              <Link
                href="/verify"
                className="focus-visible:outline-focus rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                Resend the verification link
              </Link>
              .
            </>
          ) : null}
        </Alert>
      ) : null}

      <input type="hidden" name="next" value={next ?? "/dashboard"} />

      <Field
        label="Email"
        htmlFor="signin-email"
        error={state.fieldErrors?.email?.[0]}
      >
        <Input
          id="signin-email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          aria-invalid={Boolean(state.fieldErrors?.email) || undefined}
          aria-describedby={
            state.fieldErrors?.email ? "signin-email-error" : undefined
          }
        />
      </Field>

      <Field
        label="Password"
        htmlFor="signin-password"
        error={state.fieldErrors?.password?.[0]}
      >
        <Input
          id="signin-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          aria-invalid={Boolean(state.fieldErrors?.password) || undefined}
          aria-describedby={
            state.fieldErrors?.password ? "signin-password-error" : undefined
          }
        />
      </Field>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Checkbox id="signin-remember" name="rememberMe" value="on" />
          <label htmlFor="signin-remember" className="text-ink-700 text-sm">
            Keep me signed in
          </label>
        </div>
        <Link
          href="/reset"
          className="text-accent-700 focus-visible:outline-focus rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Forgot password?
        </Link>
      </div>

      <Button type="submit" className="w-full" loading={pending}>
        {pending ? "Signing in" : "Sign in"}
        {!pending ? <ArrowRight aria-hidden="true" /> : null}
      </Button>

      <p className="text-muted text-center text-sm">
        New to ApplyPilot?{" "}
        <Link
          href="/sign-up"
          className="text-accent-700 focus-visible:outline-focus rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Create an account
        </Link>
      </p>
    </form>
  );
}
