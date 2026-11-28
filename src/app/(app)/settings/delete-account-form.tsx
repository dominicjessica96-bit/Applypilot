"use client";

import { useActionState } from "react";
import { Trash2 } from "lucide-react";

import { deleteAccountAction } from "@/app/(auth)/actions";
import { initialAuthState } from "@/app/(auth)/action-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

export function DeleteAccountForm() {
  const [state, formAction, pending] = useActionState(
    deleteAccountAction,
    initialAuthState,
  );

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.status === "error" && state.message ? (
        <Alert tone="danger" title="Deletion was not started">
          {state.message}
        </Alert>
      ) : null}

      <Field
        label="Type DELETE to confirm"
        htmlFor="delete-confirm"
        hint="This closes your workspace and revokes every session. Data is removed within 24 hours."
      >
        <Input
          id="delete-confirm"
          name="confirm"
          autoComplete="off"
          spellCheck={false}
          placeholder="DELETE"
          required
        />
      </Field>

      <Button type="submit" variant="destructive" loading={pending}>
        {pending ? "Closing your workspace" : "Delete my account"}
        {!pending ? <Trash2 aria-hidden="true" /> : null}
      </Button>
    </form>
  );
}
