"use client";

import { useActionState } from "react";
import { Save } from "lucide-react";

import { updatePreferencesAction } from "@/app/(app)/actions";
import { initialFormState } from "@/app/(app)/form-state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { CheckboxField } from "@/components/ui/checkbox";
import { Field, Input, Select, Textarea } from "@/components/ui/field";

export type PreferencesDefaults = {
  titles: string[];
  locations: string[];
  workModes: string[];
  minYears: string;
  maxYears: string;
  authorization: string;
  excludedCompanies: string[];
};

const workModeOptions = [
  { value: "remote", label: "Remote" },
  { value: "hybrid", label: "Hybrid" },
  { value: "onsite", label: "On-site" },
];

export function PreferencesForm({
  defaults,
}: {
  defaults: PreferencesDefaults;
}) {
  const [state, formAction, pending] = useActionState(
    updatePreferencesAction,
    initialFormState,
  );

  return (
    <form action={formAction} className="space-y-6" noValidate>
      {state.status === "success" && state.message ? (
        <Alert tone="success" title="Saved">
          {state.message}
        </Alert>
      ) : null}

      {state.status === "error" && state.message ? (
        <Alert tone="danger" title="We could not save your preferences">
          {state.message}
        </Alert>
      ) : null}

      <Field
        label="Job titles"
        htmlFor="pref-titles"
        error={state.fieldErrors?.titles?.[0]}
        hint="Separate with commas. For example: Frontend Engineer, Product Designer"
      >
        <Input
          id="pref-titles"
          name="titles"
          defaultValue={defaults.titles.join(", ")}
          aria-invalid={Boolean(state.fieldErrors?.titles) || undefined}
          aria-describedby={
            state.fieldErrors?.titles ? "pref-titles-error" : "pref-titles-hint"
          }
        />
      </Field>

      <Field
        label="Locations"
        htmlFor="pref-locations"
        error={state.fieldErrors?.locations?.[0]}
        hint="Cities, countries, or “Remote”. Separate with commas."
      >
        <Input
          id="pref-locations"
          name="locations"
          defaultValue={defaults.locations.join(", ")}
          aria-invalid={Boolean(state.fieldErrors?.locations) || undefined}
          aria-describedby={
            state.fieldErrors?.locations
              ? "pref-locations-error"
              : "pref-locations-hint"
          }
        />
      </Field>

      <fieldset className="space-y-3">
        <legend className="text-ink-900 text-sm font-medium">Work mode</legend>
        <div className="grid gap-3 sm:grid-cols-3">
          {workModeOptions.map((option) => (
            <CheckboxField
              key={option.value}
              id={`pref-mode-${option.value}`}
              name="workModes"
              value={option.value}
              label={option.label}
              defaultChecked={defaults.workModes.includes(option.value)}
            />
          ))}
        </div>
      </fieldset>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          label="Minimum years of experience"
          htmlFor="pref-min-years"
          error={state.fieldErrors?.minYears?.[0]}
          optional
        >
          <Input
            id="pref-min-years"
            name="minYears"
            type="number"
            inputMode="numeric"
            min={0}
            max={60}
            defaultValue={defaults.minYears}
            aria-invalid={Boolean(state.fieldErrors?.minYears) || undefined}
            aria-describedby={
              state.fieldErrors?.minYears ? "pref-min-years-error" : undefined
            }
          />
        </Field>

        <Field
          label="Maximum years of experience"
          htmlFor="pref-max-years"
          error={state.fieldErrors?.maxYears?.[0]}
          optional
        >
          <Input
            id="pref-max-years"
            name="maxYears"
            type="number"
            inputMode="numeric"
            min={0}
            max={60}
            defaultValue={defaults.maxYears}
            aria-invalid={Boolean(state.fieldErrors?.maxYears) || undefined}
            aria-describedby={
              state.fieldErrors?.maxYears ? "pref-max-years-error" : undefined
            }
          />
        </Field>
      </div>

      <Field
        label="Work authorization"
        htmlFor="pref-authorization"
        error={state.fieldErrors?.authorization?.[0]}
        hint="Used to flag roles you are not eligible for. It never hides jobs silently."
      >
        <Select
          id="pref-authorization"
          name="authorization"
          defaultValue={defaults.authorization}
          aria-invalid={Boolean(state.fieldErrors?.authorization) || undefined}
          aria-describedby={
            state.fieldErrors?.authorization
              ? "pref-authorization-error"
              : "pref-authorization-hint"
          }
        >
          <option value="">Prefer not to say</option>
          <option value="citizen">Citizen — no restriction</option>
          <option value="permanent_resident">Permanent resident</option>
          <option value="work_visa">Work visa already held</option>
          <option value="needs_sponsorship">I need visa sponsorship</option>
        </Select>
      </Field>

      <Field
        label="Companies to exclude"
        htmlFor="pref-excluded"
        error={state.fieldErrors?.excludedCompanies?.[0]}
        hint="Separate with commas. We will not show jobs from these employers."
        optional
      >
        <Textarea
          id="pref-excluded"
          name="excludedCompanies"
          rows={3}
          defaultValue={defaults.excludedCompanies.join(", ")}
          aria-invalid={
            Boolean(state.fieldErrors?.excludedCompanies) || undefined
          }
          aria-describedby={
            state.fieldErrors?.excludedCompanies
              ? "pref-excluded-error"
              : "pref-excluded-hint"
          }
        />
      </Field>

      <div className="border-line flex flex-wrap items-center gap-3 border-t pt-5">
        <Button type="submit" loading={pending}>
          {pending ? "Saving" : "Save preferences"}
          {!pending ? <Save aria-hidden="true" /> : null}
        </Button>
        <p className="text-muted text-sm">You can change these at any time.</p>
      </div>
    </form>
  );
}
