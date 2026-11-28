"use client";

import { useActionState } from "react";
import { Save } from "lucide-react";

import { updateProfileAction } from "@/app/(app)/actions";
import { initialFormState } from "@/app/(app)/form-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";

export type ProfileDefaults = {
  fullName: string;
  headline: string;
  location: string;
  phone: string;
  linkedin: string;
  portfolio: string;
  github: string;
};

export function ProfileForm({ defaults }: { defaults: ProfileDefaults }) {
  const [state, formAction, pending] = useActionState(
    updateProfileAction,
    initialFormState,
  );

  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.status === "success" && state.message ? (
        <Alert tone="success" title="Saved">
          {state.message}
        </Alert>
      ) : null}

      {state.status === "error" && state.message ? (
        <Alert tone="danger" title="We could not save your profile">
          {state.message}
        </Alert>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="Full name"
          htmlFor="profile-name"
          error={state.fieldErrors?.fullName?.[0]}
        >
          <Input
            id="profile-name"
            name="fullName"
            autoComplete="name"
            defaultValue={defaults.fullName}
            required
            aria-invalid={Boolean(state.fieldErrors?.fullName) || undefined}
            aria-describedby={
              state.fieldErrors?.fullName ? "profile-name-error" : undefined
            }
          />
        </Field>

        <Field
          label="Headline"
          htmlFor="profile-headline"
          error={state.fieldErrors?.headline?.[0]}
          hint="For example: Frontend engineer · React, TypeScript"
          optional
        >
          <Input
            id="profile-headline"
            name="headline"
            defaultValue={defaults.headline}
            aria-invalid={Boolean(state.fieldErrors?.headline) || undefined}
            aria-describedby={
              state.fieldErrors?.headline
                ? "profile-headline-error"
                : "profile-headline-hint"
            }
          />
        </Field>

        <Field
          label="Location"
          htmlFor="profile-location"
          error={state.fieldErrors?.location?.[0]}
          hint="City and country, or “Remote”."
          optional
        >
          <Input
            id="profile-location"
            name="location"
            autoComplete="address-level2"
            defaultValue={defaults.location}
            aria-invalid={Boolean(state.fieldErrors?.location) || undefined}
            aria-describedby={
              state.fieldErrors?.location
                ? "profile-location-error"
                : "profile-location-hint"
            }
          />
        </Field>

        <Field
          label="Phone"
          htmlFor="profile-phone"
          error={state.fieldErrors?.phone?.[0]}
          hint="Only shown in applications you review."
          optional
        >
          <Input
            id="profile-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            defaultValue={defaults.phone}
            aria-invalid={Boolean(state.fieldErrors?.phone) || undefined}
            aria-describedby={
              state.fieldErrors?.phone
                ? "profile-phone-error"
                : "profile-phone-hint"
            }
          />
        </Field>
      </div>

      <fieldset className="border-line space-y-5 border-t pt-5">
        <legend className="text-ink-900 px-1 text-sm font-medium">Links</legend>

        <div className="grid gap-5 sm:grid-cols-3">
          <Field
            label="LinkedIn"
            htmlFor="profile-linkedin"
            error={state.fieldErrors?.linkedin?.[0]}
            optional
          >
            <Input
              id="profile-linkedin"
              name="linkedin"
              type="url"
              inputMode="url"
              placeholder="https://linkedin.com/in/…"
              defaultValue={defaults.linkedin}
              aria-invalid={Boolean(state.fieldErrors?.linkedin) || undefined}
              aria-describedby={
                state.fieldErrors?.linkedin
                  ? "profile-linkedin-error"
                  : undefined
              }
            />
          </Field>

          <Field
            label="Portfolio"
            htmlFor="profile-portfolio"
            error={state.fieldErrors?.portfolio?.[0]}
            optional
          >
            <Input
              id="profile-portfolio"
              name="portfolio"
              type="url"
              inputMode="url"
              placeholder="https://…"
              defaultValue={defaults.portfolio}
              aria-invalid={Boolean(state.fieldErrors?.portfolio) || undefined}
              aria-describedby={
                state.fieldErrors?.portfolio
                  ? "profile-portfolio-error"
                  : undefined
              }
            />
          </Field>

          <Field
            label="GitHub"
            htmlFor="profile-github"
            error={state.fieldErrors?.github?.[0]}
            optional
          >
            <Input
              id="profile-github"
              name="github"
              type="url"
              inputMode="url"
              placeholder="https://github.com/…"
              defaultValue={defaults.github}
              aria-invalid={Boolean(state.fieldErrors?.github) || undefined}
              aria-describedby={
                state.fieldErrors?.github ? "profile-github-error" : undefined
              }
            />
          </Field>
        </div>
      </fieldset>

      <div className="border-line flex flex-wrap items-center gap-3 border-t pt-5">
        <Button type="submit" loading={pending}>
          {pending ? "Saving" : "Save profile"}
          {!pending ? <Save aria-hidden="true" /> : null}
        </Button>
        <p className="text-muted text-sm">
          Changes apply to drafts you prepare from now on.
        </p>
      </div>
    </form>
  );
}
