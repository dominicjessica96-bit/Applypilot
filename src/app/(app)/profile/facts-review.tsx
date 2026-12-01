"use client";

import * as React from "react";
import { useActionState } from "react";
import {
  Check,
  ChevronDown,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";

import { initialFormState } from "@/app/(app)/form-state";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import type { FactKind } from "@/lib/cv/types";

import {
  deleteFactAction,
  saveFactAction,
  verifyCareerProfileAction,
} from "./cv-actions";

export type FactView = {
  id: string;
  kind: FactKind;
  title: string;
  organization: string | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  location: string | null;
  bullets: string[];
  skills: string[];
  verified: boolean;
  confidence: number | null;
  sourceQuote: string | null;
};

const KIND_ORDER: FactKind[] = [
  "experience",
  "education",
  "project",
  "certification",
  "skill",
];

const KIND_LABELS: Record<FactKind, string> = {
  experience: "Experience",
  education: "Education",
  project: "Projects",
  certification: "Certifications",
  skill: "Skills",
};

function dateRange(fact: FactView): string | null {
  if (!fact.startDate && !fact.endDate) return null;

  const end = fact.isCurrent ? "Present" : (fact.endDate ?? "");

  if (fact.startDate && end) return `${fact.startDate} – ${end}`;
  return fact.startDate ?? end;
}

function confidenceLabel(confidence: number | null): string | null {
  if (confidence === null) return null;

  if (confidence >= 0.8) return "High confidence";
  if (confidence >= 0.6) return "Medium confidence";
  return "Low confidence";
}

export function FactsReview({
  facts,
  status,
  revision,
  verifiedAt,
}: {
  facts: FactView[];
  status: "draft" | "verified";
  revision: number;
  verifiedAt: string | null;
}) {
  const [adding, setAdding] = React.useState(false);
  const [verifyState, verifyAction, verifying] = useActionState(
    verifyCareerProfileAction,
    initialFormState,
  );

  const byKind = new Map<FactKind, FactView[]>();

  for (const fact of facts) {
    const bucket = byKind.get(fact.kind) ?? [];
    bucket.push(fact);
    byKind.set(fact.kind, bucket);
  }

  const verifiedCount = facts.filter((fact) => fact.verified).length;

  return (
    <div className="space-y-6">
      {verifyState.status !== "idle" && verifyState.message ? (
        <Alert
          tone={verifyState.status === "success" ? "success" : "danger"}
          title={
            verifyState.status === "success"
              ? "Profile verified"
              : "We could not verify your profile"
          }
        >
          {verifyState.message}
        </Alert>
      ) : null}

      <div className="border-line bg-paper-50 flex flex-wrap items-center justify-between gap-4 rounded-md border p-4">
        <div className="space-y-1">
          <p className="text-ink-900 text-sm font-medium">
            {facts.length === 0
              ? "No facts yet"
              : status === "verified"
                ? `Verified — revision ${revision}`
                : `${verifiedCount} of ${facts.length} facts reviewed`}
          </p>
          <p className="text-muted max-w-xl text-sm">
            {facts.length === 0
              ? "Upload a CV above, or add your roles and education manually. Applications cannot be generated from an empty profile."
              : status === "verified"
                ? `Applications use the snapshot from ${verifiedAt ?? "your last verification"}. Editing any fact returns the profile to draft.`
                : "Verifying freezes these facts into a snapshot. Applications can only be grounded in a verified snapshot."}
          </p>
        </div>

        {facts.length > 0 ? (
          <form action={verifyAction}>
            <Button
              type="submit"
              variant={status === "verified" ? "secondary" : "primary"}
              loading={verifying}
            >
              <ShieldCheck aria-hidden="true" />
              {status === "verified" ? "Verify again" : "Verify profile"}
            </Button>
          </form>
        ) : null}
      </div>

      <div className="space-y-8">
        {KIND_ORDER.map((kind) => {
          const items = byKind.get(kind);

          if (!items || items.length === 0) return null;

          if (kind === "skill") {
            return (
              <section key={kind} aria-labelledby={`facts-${kind}`}>
                <h3
                  id={`facts-${kind}`}
                  className="text-ink-900 text-sm font-semibold"
                >
                  {KIND_LABELS[kind]}
                </h3>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {items.map((fact) => (
                    <li
                      key={fact.id}
                      className="border-line-strong bg-surface flex items-center gap-1 rounded-full border py-1 pr-1 pl-3 text-sm"
                    >
                      <span className="text-ink-900">{fact.title}</span>
                      {fact.verified ? (
                        <Check
                          className="text-success-700 size-3.5"
                          aria-label="Verified"
                        />
                      ) : null}
                      <DeleteFactButton
                        factId={fact.id}
                        label={fact.title}
                        iconOnly
                      />
                    </li>
                  ))}
                </ul>
              </section>
            );
          }

          return (
            <section key={kind} aria-labelledby={`facts-${kind}`}>
              <h3
                id={`facts-${kind}`}
                className="text-ink-900 text-sm font-semibold"
              >
                {KIND_LABELS[kind]}
              </h3>
              <ul className="border-line divide-line mt-3 divide-y rounded-md border">
                {items.map((fact) => (
                  <FactRow key={fact.id} fact={fact} />
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <div className="border-line border-t pt-5">
        {adding ? (
          <div className="border-line bg-paper-50 rounded-md border p-4">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-ink-900 text-sm font-semibold">
                Add an entry
              </h3>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setAdding(false)}
              >
                <X aria-hidden="true" /> Cancel
              </Button>
            </div>
            <FactForm submitLabel="Add entry" onDone={() => setAdding(false)} />
          </div>
        ) : (
          <Button
            type="button"
            variant="secondary"
            onClick={() => setAdding(true)}
          >
            <Plus aria-hidden="true" /> Add an entry manually
          </Button>
        )}
      </div>
    </div>
  );
}

function FactRow({ fact }: { fact: FactView }) {
  const [editing, setEditing] = React.useState(false);
  const range = dateRange(fact);
  const confidence = confidenceLabel(fact.confidence);

  return (
    <li className="p-4">
      {editing ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-ink-900 text-sm font-medium">Edit entry</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setEditing(false)}
            >
              <X aria-hidden="true" /> Cancel
            </Button>
          </div>
          <FactForm
            fact={fact}
            submitLabel="Save entry"
            onDone={() => setEditing(false)}
          />
        </div>
      ) : (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-ink-900 text-sm font-medium">{fact.title}</p>
              {fact.verified ? (
                <Badge variant="success">Verified</Badge>
              ) : (
                <Badge variant="warning">Review</Badge>
              )}
              {confidence ? (
                <span className="text-muted text-xs">{confidence}</span>
              ) : null}
            </div>

            <p className="text-muted mt-1 text-sm">
              {[fact.organization, range, fact.location]
                .filter(Boolean)
                .join(" · ")}
            </p>

            {fact.bullets.length > 0 ? (
              <ul className="text-ink-700 mt-2 list-disc space-y-1 pl-5 text-sm">
                {fact.bullets.map((bullet, index) => (
                  <li key={index}>{bullet}</li>
                ))}
              </ul>
            ) : null}

            {fact.sourceQuote ? (
              <details className="text-muted mt-2 text-xs">
                <summary className="flex cursor-pointer items-center gap-1 select-none">
                  <ChevronDown className="size-3.5" aria-hidden="true" />
                  Source from your CV
                </summary>
                <p className="border-line mt-1.5 border-l-2 pl-2 whitespace-pre-line">
                  {fact.sourceQuote}
                </p>
              </details>
            ) : null}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setEditing(true)}
              aria-label={`Edit ${fact.title}`}
            >
              <Pencil aria-hidden="true" /> Edit
            </Button>
            <DeleteFactButton factId={fact.id} label={fact.title} />
          </div>
        </div>
      )}
    </li>
  );
}

function DeleteFactButton({
  factId,
  label,
  iconOnly = false,
}: {
  factId: string;
  label: string;
  iconOnly?: boolean;
}) {
  const [armed, setArmed] = React.useState(false);
  const [state, action, pending] = useActionState(
    deleteFactAction,
    initialFormState,
  );

  if (!armed) {
    return (
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setArmed(true)}
        aria-label={`Remove ${label}`}
        title={state.status === "error" ? state.message : undefined}
        className={iconOnly ? "size-7 rounded-full p-0" : undefined}
      >
        <Trash2 aria-hidden="true" />
        {iconOnly ? null : "Remove"}
      </Button>
    );
  }

  return (
    <form action={action} className="flex items-center gap-1">
      <input type="hidden" name="factId" value={factId} />
      <Button
        type="submit"
        variant="destructive"
        size="sm"
        loading={pending}
        aria-label={`Confirm removing ${label}`}
      >
        {iconOnly ? <Trash2 aria-hidden="true" /> : "Confirm"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => setArmed(false)}
        aria-label="Cancel"
        className={iconOnly ? "size-7 rounded-full p-0" : undefined}
      >
        <X aria-hidden="true" />
        {iconOnly ? null : "Cancel"}
      </Button>
    </form>
  );
}

function FactForm({
  fact,
  submitLabel,
  onDone,
}: {
  fact?: FactView;
  submitLabel: string;
  onDone: () => void;
}) {
  const [state, action, pending] = useActionState(
    saveFactAction,
    initialFormState,
  );

  React.useEffect(() => {
    if (state.status === "success") onDone();
  }, [state, onDone]);

  const prefix = fact ? `fact-${fact.id}` : "fact-new";

  return (
    <form action={action} className="space-y-4" noValidate>
      {fact ? <input type="hidden" name="factId" value={fact.id} /> : null}

      {state.status === "error" && state.message ? (
        <Alert tone="danger">{state.message}</Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Type"
          htmlFor={`${prefix}-kind`}
          error={state.fieldErrors?.kind?.[0]}
        >
          <Select
            id={`${prefix}-kind`}
            name="kind"
            defaultValue={fact?.kind ?? "experience"}
          >
            {KIND_ORDER.map((kind) => (
              <option key={kind} value={kind}>
                {KIND_LABELS[kind]}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Title"
          htmlFor={`${prefix}-title`}
          error={state.fieldErrors?.title?.[0]}
          hint="Role, qualification, project, or skill."
        >
          <Input
            id={`${prefix}-title`}
            name="title"
            defaultValue={fact?.title ?? ""}
            required
            aria-invalid={Boolean(state.fieldErrors?.title) || undefined}
          />
        </Field>

        <Field
          label="Organisation"
          htmlFor={`${prefix}-org`}
          error={state.fieldErrors?.organization?.[0]}
          optional
        >
          <Input
            id={`${prefix}-org`}
            name="organization"
            defaultValue={fact?.organization ?? ""}
          />
        </Field>

        <Field
          label="Location"
          htmlFor={`${prefix}-location`}
          error={state.fieldErrors?.location?.[0]}
          optional
        >
          <Input
            id={`${prefix}-location`}
            name="location"
            defaultValue={fact?.location ?? ""}
          />
        </Field>

        <Field
          label="Start"
          htmlFor={`${prefix}-start`}
          error={state.fieldErrors?.startDate?.[0]}
          hint="For example: Jan 2022"
          optional
        >
          <Input
            id={`${prefix}-start`}
            name="startDate"
            defaultValue={fact?.startDate ?? ""}
          />
        </Field>

        <Field
          label="End"
          htmlFor={`${prefix}-end`}
          error={state.fieldErrors?.endDate?.[0]}
          hint="Leave blank if this is current."
          optional
        >
          <Input
            id={`${prefix}-end`}
            name="endDate"
            defaultValue={fact?.endDate ?? ""}
          />
        </Field>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="isCurrent"
          defaultChecked={fact?.isCurrent ?? false}
          className="accent-accent size-4"
        />
        <span className="text-ink-900">This is my current role or study</span>
      </label>

      <Field
        label="Highlights"
        htmlFor={`${prefix}-bullets`}
        error={state.fieldErrors?.bullets?.[0]}
        hint="One per line. Short, specific, and true."
        optional
      >
        <Textarea
          id={`${prefix}-bullets`}
          name="bullets"
          rows={4}
          defaultValue={(fact?.bullets ?? []).join("\n")}
        />
      </Field>

      <Field
        label="Skills used"
        htmlFor={`${prefix}-skills`}
        error={state.fieldErrors?.skills?.[0]}
        hint="Comma separated."
        optional
      >
        <Input
          id={`${prefix}-skills`}
          name="skills"
          defaultValue={(fact?.skills ?? []).join(", ")}
        />
      </Field>

      <Button type="submit" loading={pending}>
        {!pending ? <Check aria-hidden="true" /> : null}
        {submitLabel}
      </Button>
    </form>
  );
}
