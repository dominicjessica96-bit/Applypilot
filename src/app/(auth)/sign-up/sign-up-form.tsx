"use client";

import Link from "next/link";
import { useActionState } from "react";
import { AlertCircle, ArrowRight, CheckCircle2 } from "lucide-react";

import { signUpAction } from "@/app/(auth)/actions";
import { initialAuthState } from "@/app/(auth)/action-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, Input } from "@/components/ui/field";

export function SignUpForm() {
  const [state, formAction, pending] = useActionState(
    signUpAction,
    initialAuthState,
  );

  if (state.status === "success") {
    return (
      <div className="space-y-4">
        <Alert tone="success" title="Check your email">
          {state.message}
        </Alert>
        <p className="text-muted text-sm leading-6">
          The link opens in this browser. If it has expired, you can{" "}
          <Link
            href="/verify"
            className="text-accent-700 focus-visible:outline-focus rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            request a new verification link
          </Link>
          .
        </p>
        <Button asChild variant="secondary" className="w-full">
          <Link href="/sign-in">
            Go to sign in
            <ArrowRight aria-hidden="true" />
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.status === "error" && state.message ? (
        <Alert tone="danger" title="We could not create your account">
          {state.message}
        </Alert>
      ) : null}

      <Field
        label="Full name"
        htmlFor="signup-name"
        error={state.fieldErrors?.name?.[0]}
        hint="Use the name you want on your applications."
      >
        <Input
          id="signup-name"
          name="name"
          autoComplete="name"
          required
          aria-invalid={Boolean(state.fieldErrors?.name) || undefined}
          aria-describedby={
            state.fieldErrors?.name ? "signup-name-error" : "signup-name-hint"
          }
        />
      </Field>

      <Field
        label="Email"
        htmlFor="signup-email"
        error={state.fieldErrors?.email?.[0]}
        hint="We send one verification link. It expires in 15 minutes."
      >
        <Input
          id="signup-email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          required
          aria-invalid={Boolean(state.fieldErrors?.email) || undefined}
          aria-describedby={
            state.fieldErrors?.email
              ? "signup-email-error"
              : "signup-email-hint"
          }
        />
      </Field>

      <Field
        label="Password"
        htmlFor="signup-password"
        error={state.fieldErrors?.password?.[0]}
        hint="At least 8 characters. A passphrase is easier to remember."
      >
        <Input
          id="signup-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          aria-invalid={Boolean(state.fieldErrors?.password) || undefined}
          aria-describedby={
            state.fieldErrors?.password
              ? "signup-password-error"
              : "signup-password-hint"
          }
        />
      </Field>

      <div className="space-y-2">
        <div className="flex items-start gap-3">
          <Checkbox
            id="signup-consent"
            name="consent"
            value="on"
            className="mt-0.5"
          />
          <label
            htmlFor="signup-consent"
            className="text-ink-700 text-sm leading-6"
          >
            I agree to the{" "}
            <Link
              href="/privacy"
              className="text-accent-700 focus-visible:outline-focus rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              privacy notice
            </Link>{" "}
            and{" "}
            <Link
              href="/terms"
              className="text-accent-700 focus-visible:outline-focus rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
            >
              terms
            </Link>
            .
          </label>
        </div>
        {state.fieldErrors?.consent?.[0] ? (
          <p
            id="signup-consent-error"
            role="alert"
            className="text-danger-700 flex items-start gap-1.5 text-sm"
          >
            <AlertCircle
              className="mt-0.5 size-4 shrink-0"
              aria-hidden="true"
            />
            {state.fieldErrors.consent[0]}
          </p>
        ) : null}
      </div>

      <Button type="submit" className="w-full" loading={pending}>
        {pending ? "Creating your account" : "Create account"}
        {!pending ? <CheckCircle2 aria-hidden="true" /> : null}
      </Button>

      <p className="text-muted text-center text-sm">
        Already have an account?{" "}
        <Link
          href="/sign-in"
          className="text-accent-700 focus-visible:outline-focus rounded-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          Sign in
        </Link>
      </p>
    </form>
  );
}
