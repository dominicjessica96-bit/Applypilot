"use client";

import { useActionState } from "react";
import { Bookmark, BookmarkCheck } from "lucide-react";

import { Button } from "@/components/ui/button";

import { initialFormState } from "../form-state";
import { saveJobAction, unsaveJobAction } from "./actions";

export function SaveJobButton({
  jobId,
  saved,
  size = "sm",
}: {
  jobId: string;
  saved: boolean;
  size?: "sm" | "md";
}) {
  const [state, action, pending] = useActionState(
    saved ? unsaveJobAction : saveJobAction,
    initialFormState,
  );

  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="jobId" value={jobId} />
      <Button
        type="submit"
        size={size}
        variant={saved ? "secondary" : "primary"}
        loading={pending}
      >
        {!pending ? (
          saved ? (
            <BookmarkCheck aria-hidden="true" />
          ) : (
            <Bookmark aria-hidden="true" />
          )
        ) : null}
        {pending ? "Saving…" : saved ? "Saved" : "Save job"}
      </Button>
      {state.status === "error" && state.message ? (
        <span
          role="alert"
          className="text-danger-700 max-w-48 text-right text-xs"
        >
          {state.message}
        </span>
      ) : null}
    </form>
  );
}
