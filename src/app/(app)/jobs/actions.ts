"use server";

import { refresh, revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import { deriveWorkMode } from "@/lib/jobs/normalize";
import { recordAuditEvent } from "@/lib/repositories/audit";
import {
  removeSavedJob,
  saveJobForUser,
  upsertPastedJob,
} from "@/lib/repositories/jobs";
import { requestContextFrom } from "@/lib/security/request";
import { requireSession } from "@/lib/session";

import type { FormState } from "../form-state";

const jobIdSchema = z.uuid();

function refreshJobPages(jobId?: string): void {
  revalidatePath("/jobs");
  if (jobId) revalidatePath(`/jobs/${jobId}`);
  revalidatePath("/dashboard");
  revalidatePath("/applications");
  refresh();
}

export async function saveJobAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const { user } = await requireSession();
  const parsed = jobIdSchema.safeParse(formData.get("jobId"));

  if (!parsed.success) {
    return { status: "error", message: "That job could not be found." };
  }

  const saved = await saveJobForUser(user.id, parsed.data);

  if (!saved) {
    return { status: "error", message: "That job is no longer available." };
  }

  const context = requestContextFrom(await headers());

  await recordAuditEvent({
    userId: user.id,
    action: "job.saved",
    recordType: "job",
    recordId: parsed.data,
    requestId: context.requestId,
  });

  refreshJobPages(parsed.data);

  return { status: "success", message: "Saved to your applications." };
}

export async function unsaveJobAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const { user } = await requireSession();
  const parsed = jobIdSchema.safeParse(formData.get("jobId"));

  if (!parsed.success) {
    return { status: "error", message: "That job could not be found." };
  }

  const removed = await removeSavedJob(user.id, parsed.data);

  if (!removed) {
    return {
      status: "error",
      message:
        "This job has moved past saved, so it stays in your application tracker.",
    };
  }

  const context = requestContextFrom(await headers());

  await recordAuditEvent({
    userId: user.id,
    action: "job.unsaved",
    recordType: "job",
    recordId: parsed.data,
    requestId: context.requestId,
  });

  refreshJobPages(parsed.data);

  return { status: "success", message: "Removed from saved jobs." };
}

const pasteSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, "Add the job title.")
    .max(160, "Use 160 characters or fewer."),
  company: z
    .string()
    .trim()
    .min(1, "Add the company name.")
    .max(160, "Use 160 characters or fewer."),
  location: z.string().trim().max(160, "Use 160 characters or fewer."),
  url: z
    .string()
    .trim()
    .max(500, "Use 500 characters or fewer.")
    .refine(
      (value) => value === "" || /^https?:\/\/\S+$/i.test(value),
      "Enter a full address starting with https://",
    ),
  description: z
    .string()
    .trim()
    .min(80, "Paste at least a few lines of the description.")
    .max(20_000, "Paste 20,000 characters or fewer."),
});

/**
 * Fallback for a posting that is not in the catalog. The stored job is private
 * to this account, so a pasted description never appears in another feed.
 */
export async function pasteJobAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const { user } = await requireSession();

  const parsed = pasteSchema.safeParse({
    title: formData.get("title") ?? "",
    company: formData.get("company") ?? "",
    location: formData.get("location") ?? "",
    url: formData.get("url") ?? "",
    description: formData.get("description") ?? "",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { title, company, location, url, description } = parsed.data;

  const pasted = await upsertPastedJob(user.id, {
    title,
    company,
    location: location === "" ? null : location,
    sourceUrl: url,
    workMode: deriveWorkMode({ location, description }),
    descriptionText: description,
  });

  // Save it straight away so it is easy to find even when the feed is filtered
  // by preferences that do not mention it.
  await saveJobForUser(user.id, pasted.id);

  const context = requestContextFrom(await headers());

  await recordAuditEvent({
    userId: user.id,
    action: "job.pasted",
    recordType: "job",
    recordId: pasted.id,
    requestId: context.requestId,
  });

  refreshJobPages(pasted.id);

  return {
    status: "success",
    message: "Saved to your list. Open it from Saved jobs to review it.",
  };
}
