"use client";

import { useActionState } from "react";

import { resetPasswordAction } from "@/app/(auth)/actions";
import { initialAuthState } from "@/app/(auth)/action-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

export function ResetPasswordForm({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(
    resetPasswordAction,
    initialAuthState,
  );

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.status === "error" && state.message ? (
        <Alert tone="danger" title="We could not change your password">
          {state.message}
        </Alert>
      ) : null}

      <input type="hidden" name="token" value={token} />

      <Field
        label="New password"
        htmlFor="new-password"
        error={state.fieldErrors?.password?.[0]}
        hint="At least 8 characters."
      >
        <Input
          id="new-password"
          name="password"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          aria-invalid={Boolean(state.fieldErrors?.password) || undefined}
          aria-describedby={
            state.fieldErrors?.password
              ? "new-password-error"
              : "new-password-hint"
          }
        />
      </Field>

      <Field
        label="Confirm new password"
        htmlFor="confirm-password"
        error={state.fieldErrors?.confirmPassword?.[0]}
      >
        <Input
          id="confirm-password"
          name="confirmPassword"
          type="password"
          autoComplete="new-password"
          minLength={8}
          required
          aria-invalid={
            Boolean(state.fieldErrors?.confirmPassword) || undefined
          }
          aria-describedby={
            state.fieldErrors?.confirmPassword
              ? "confirm-password-error"
              : undefined
          }
        />
      </Field>

      <Button type="submit" className="w-full" loading={pending}>
        {pending ? "Changing password" : "Change password"}
      </Button>

      <p className="text-muted text-center text-sm">
        This signs out every other session.
      </p>
    </form>
  );
}
