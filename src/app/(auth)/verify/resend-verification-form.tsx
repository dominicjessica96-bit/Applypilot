"use client";

import Link from "next/link";
import { useActionState } from "react";

import { resendVerificationAction } from "@/app/(auth)/actions";
import { initialAuthState } from "@/app/(auth)/action-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

export function ResendVerificationForm({
  defaultEmail = "",
}: {
  defaultEmail?: string;
}) {
  const [state, formAction, pending] = useActionState(
    resendVerificationAction,
    initialAuthState,
  );

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.status === "success" ? (
        <Alert tone="success" title="Request received">
          {state.message}
        </Alert>
      ) : null}

      {state.status === "error" && state.message ? (
        <Alert tone="danger" title="We could not send a link">
          {state.message}
        </Alert>
      ) : null}

      <Field
        label="Email"
        htmlFor="verify-email"
        error={state.fieldErrors?.email?.[0]}
        hint="Use the address you signed up with."
      >
        <Input
          id="verify-email"
          name="email"
          type="email"
          autoComplete="email"
          defaultValue={defaultEmail}
          required
          aria-invalid={Boolean(state.fieldErrors?.email) || undefined}
          aria-describedby={
            state.fieldErrors?.email
              ? "verify-email-error"
              : "verify-email-hint"
          }
        />
      </Field>

      <Button type="submit" className="w-full" loading={pending}>
        {pending ? "Sending" : "Send a new verification link"}
      </Button>

      <p className="text-muted text-center text-sm">
        Already verified?{" "}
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
