"use client";

import { useActionState } from "react";
import { ClipboardPaste } from "lucide-react";

import { initialFormState } from "@/app/(app)/form-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/field";

import { pasteJobAction } from "./actions";

export function PasteJobForm() {
  const [state, action, pending] = useActionState(
    pasteJobAction,
    initialFormState,
  );

  return (
    <details className="border-line bg-paper-50 group rounded-md border p-4">
      <summary className="text-ink-900 flex cursor-pointer list-none items-center gap-2 text-sm font-medium select-none">
        <ClipboardPaste className="text-accent-700 size-4" aria-hidden="true" />
        Paste a job you found elsewhere
        <span className="text-muted ml-auto text-xs group-open:hidden">
          Optional
        </span>
      </summary>

      <p className="text-muted mt-3 text-sm leading-6">
        Use this when a role is not in the list. It is stored privately for your
        account and is never shown to anyone else.
      </p>

      {state.status === "success" && state.message ? (
        <Alert tone="success" title="Added" className="mt-4">
          {state.message}
        </Alert>
      ) : null}

      {state.status === "error" && state.message ? (
        <Alert tone="danger" title="We could not add that job" className="mt-4">
          {state.message}
        </Alert>
      ) : null}

      <form action={action} className="mt-4 space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Job title"
            htmlFor="paste-title"
            error={state.fieldErrors?.title?.[0]}
          >
            <Input
              id="paste-title"
              name="title"
              required
              aria-invalid={Boolean(state.fieldErrors?.title) || undefined}
            />
          </Field>

          <Field
            label="Company"
            htmlFor="paste-company"
            error={state.fieldErrors?.company?.[0]}
          >
            <Input
              id="paste-company"
              name="company"
              required
              aria-invalid={Boolean(state.fieldErrors?.company) || undefined}
            />
          </Field>

          <Field
            label="Location"
            htmlFor="paste-location"
            error={state.fieldErrors?.location?.[0]}
            optional
          >
            <Input id="paste-location" name="location" />
          </Field>

          <Field
            label="Original link"
            htmlFor="paste-url"
            error={state.fieldErrors?.url?.[0]}
            hint="If you have it. It helps you get back to the posting."
            optional
          >
            <Input
              id="paste-url"
              name="url"
              type="url"
              placeholder="https://"
              aria-invalid={Boolean(state.fieldErrors?.url) || undefined}
            />
          </Field>
        </div>

        <Field
          label="Job description"
          htmlFor="paste-description"
          error={state.fieldErrors?.description?.[0]}
          hint="Paste the text you can see. It stays private and is only used to check your fit."
        >
          <Textarea
            id="paste-description"
            name="description"
            rows={6}
            required
            aria-invalid={Boolean(state.fieldErrors?.description) || undefined}
          />
        </Field>

        <Button type="submit" loading={pending}>
          {pending ? "Adding job" : "Add and save this job"}
        </Button>
      </form>
    </details>
  );
}
