"use server";

import { createHash } from "node:crypto";

import { refresh, revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import {
  CvValidationError,
  DOCX_MIME,
  MAX_CV_BYTES,
  PDF_MIME,
  extractCvText,
} from "@/lib/cv/extract";
import { parseCvDraft } from "@/lib/cv/draft";
import { FACT_KINDS } from "@/lib/cv/types";
import {
  EmptyProfileError,
  addFact,
  deleteFact,
  replaceFacts,
  updateFact,
  verifyCareerProfile,
} from "@/lib/repositories/career-profiles";
import { recordAuditEvent } from "@/lib/repositories/audit";
import { createCvFile } from "@/lib/repositories/cv-files";
import { getProfile, updateProfile } from "@/lib/repositories/profiles";
import { requestContextFrom } from "@/lib/security/request";
import {
  StorageKeyError,
  StorageNotConfiguredError,
  assertUserKey,
  buildUserKey,
  createUploadUrl,
  deleteObject,
  readObject,
} from "@/lib/storage/blob";
import { requireSession } from "@/lib/session";

import type { FormState } from "../form-state";

const CV_MIMES = [PDF_MIME, DOCX_MIME] as const;

const ticketSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  contentType: z.enum(CV_MIMES),
  sizeBytes: z.number().int().positive().max(MAX_CV_BYTES),
});

export type UploadTicket =
  | {
      ok: true;
      uploadUrl: string;
      key: string;
      contentType: (typeof CV_MIMES)[number];
    }
  | { ok: false; error: string };

/**
 * Step 1 of the upload: validate the declared file and hand back a short-lived
 * presigned PUT. The signature pins the content type and 10 MB ceiling, so the
 * browser cannot upload something else.
 */
export async function createCvUploadAction(input: {
  fileName: string;
  contentType: string;
  sizeBytes: number;
}): Promise<UploadTicket> {
  const { user } = await requireSession();

  const parsed = ticketSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: "Upload a PDF or Word (.docx) file that is 10 MB or smaller.",
    };
  }

  try {
    const key = buildUserKey(user.id, parsed.data.fileName);

    const uploadUrl = await createUploadUrl({
      userId: user.id,
      key,
      contentType: parsed.data.contentType,
      sizeBytes: parsed.data.sizeBytes,
    });

    return {
      ok: true,
      uploadUrl,
      key,
      contentType: parsed.data.contentType,
    };
  } catch (error) {
    return { ok: false, error: storageMessage(error) };
  }
}

export type UploadResult =
  | {
      ok: true;
      fileId: string;
      factCount: number;
      pageCount: number;
      filledContactFields: string[];
    }
  | { ok: false; error: string };

const completeSchema = z.object({
  key: z.string().min(1).max(1024),
  originalName: z.string().trim().min(1).max(200),
  contentType: z.enum(CV_MIMES),
  sizeBytes: z.number().int().positive().max(MAX_CV_BYTES),
});

/**
 * Step 2: read the object back from private storage (never trusting the
 * browser's claim about its contents), extract text, and replace the fact
 * draft. Existing facts are only replaced when the parse finds something.
 */
export async function completeCvUploadAction(input: {
  key: string;
  originalName: string;
  contentType: string;
  sizeBytes: number;
}): Promise<UploadResult> {
  const { user } = await requireSession();

  const parsed = completeSchema.safeParse(input);

  if (!parsed.success) {
    return {
      ok: false,
      error: "That upload did not arrive intact. Try again.",
    };
  }

  const data = parsed.data;

  try {
    assertUserKey(user.id, data.key);
  } catch (error) {
    return { ok: false, error: storageMessage(error) };
  }

  let bytes: Uint8Array;

  try {
    bytes = await readObject(data.key);
  } catch {
    return {
      ok: false,
      error: "We could not read the uploaded file. Choose it and upload again.",
    };
  }

  if (bytes.byteLength > MAX_CV_BYTES) {
    await discard(data.key);
    return { ok: false, error: "That file is larger than 10 MB." };
  }

  let extracted: Awaited<ReturnType<typeof extractCvText>>;

  try {
    extracted = await extractCvText(bytes);
  } catch (error) {
    await discard(data.key);

    if (error instanceof CvValidationError) {
      return { ok: false, error: error.message };
    }

    return {
      ok: false,
      error:
        "That file could not be opened. Try exporting it again as PDF or .docx.",
    };
  }

  const draft = parseCvDraft(extracted.text);

  if (draft.facts.length === 0) {
    await discard(data.key);

    return {
      ok: false,
      error:
        "We read the file but could not find any roles, education, or skills. Add them manually below — nothing in your profile was changed.",
    };
  }

  let fileId: string;
  let factCount = 0;

  try {
    const facts = await replaceFacts(user.id, draft.facts);

    fileId = (
      await createCvFile(user.id, {
        storagePath: data.key,
        originalName: data.originalName,
        mime: extracted.mime,
        sizeBytes: bytes.byteLength,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        pageCount: extracted.pageCount,
        parseStatus: "parsed",
      })
    ).id;

    factCount = facts.length;
  } catch {
    await discard(data.key);

    return {
      ok: false,
      error:
        "Something went wrong while saving your profile. Try the upload again.",
    };
  }

  const filledContactFields = await fillBlankContact(user.id, draft.contact);

  const context = requestContextFrom(await headers());

  await recordAuditEvent({
    userId: user.id,
    action: "cv.uploaded",
    recordType: "cv_file",
    recordId: fileId,
    requestId: context.requestId,
    metadata: {
      factCount,
      pageCount: extracted.pageCount,
      filledContactFields,
    },
  });

  refreshCareerPages();

  return {
    ok: true,
    fileId,
    factCount,
    pageCount: extracted.pageCount,
    filledContactFields,
  };
}

/** Fills only fields the user has left blank. Never overwrites their edits. */
async function fillBlankContact(
  userId: string,
  contact: {
    email: string | null;
    phone: string | null;
    links: Record<string, string>;
  },
): Promise<string[]> {
  const profile = await getProfile(userId);

  if (!profile) return [];

  const filled: string[] = [];
  const patch: Parameters<typeof updateProfile>[1] = {};

  if (!profile.phone && contact.phone) {
    patch.phone = contact.phone;
    filled.push("phone");
  }

  const existingLinks = profile.links ?? {};
  const missingLinks = Object.fromEntries(
    Object.entries(contact.links).filter(
      ([name, value]) => !existingLinks[name] && value,
    ),
  );

  if (Object.keys(missingLinks).length > 0) {
    patch.links = { ...existingLinks, ...missingLinks };
    filled.push(...Object.keys(missingLinks));
  }

  if (Object.keys(patch).length === 0) return [];

  await updateProfile(userId, patch);

  return filled;
}

async function discard(key: string): Promise<void> {
  try {
    await deleteObject(key);
  } catch {
    // The object is private and unreferenced; failing to delete is not fatal.
  }
}

function storageMessage(error: unknown): string {
  if (error instanceof StorageNotConfiguredError) {
    return "File storage is not set up yet. You can still add your details manually.";
  }

  if (error instanceof StorageKeyError) {
    return "That upload does not belong to this account.";
  }

  return "We could not prepare the upload. Try again in a moment.";
}

const factSchema = z.object({
  factId: z.uuid().optional(),
  kind: z.enum(FACT_KINDS),
  title: z
    .string()
    .trim()
    .min(2, "Add a title of at least two characters.")
    .max(200, "Use 200 characters or fewer."),
  organization: z.string().trim().max(200, "Use 200 characters or fewer."),
  startDate: z.string().trim().max(40, "Use 40 characters or fewer."),
  endDate: z.string().trim().max(40, "Use 40 characters or fewer."),
  isCurrent: z.boolean(),
  location: z.string().trim().max(120, "Use 120 characters or fewer."),
  bullets: z
    .array(z.string().trim().min(1).max(600))
    .max(20, "Use 20 bullet points or fewer."),
  skills: z
    .array(z.string().trim().min(1).max(60))
    .max(30, "Use 30 skills or fewer."),
});

function splitLines(value: FormDataEntryValue | null): string[] {
  if (typeof value !== "string") return [];

  return value
    .split(/\r?\n/)
    .map((line) => line.replace(/^[-•*–—\s]+/, "").trim())
    .filter(Boolean);
}

function splitCsv(value: FormDataEntryValue | null): string[] {
  if (typeof value !== "string") return [];

  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Re-renders the pages that read career data. `revalidatePath` clears the
 * server cache; `refresh()` updates the tab that made the change, which is what
 * makes a finished upload appear without a manual reload.
 */
function refreshCareerPages(): void {
  revalidatePath("/profile");
  revalidatePath("/dashboard");
  refresh();
}

function blankToNull(value: string): string | null {
  return value === "" ? null : value;
}

/** Adds a fact, or updates one the user owns. Editing un-verifies the profile. */
export async function saveFactAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const { user } = await requireSession();

  const rawId = formData.get("factId");

  const parsed = factSchema.safeParse({
    factId: typeof rawId === "string" && rawId !== "" ? rawId : undefined,
    kind: formData.get("kind") ?? "",
    title: formData.get("title") ?? "",
    organization: formData.get("organization") ?? "",
    startDate: formData.get("startDate") ?? "",
    endDate: formData.get("endDate") ?? "",
    isCurrent: formData.get("isCurrent") === "on",
    location: formData.get("location") ?? "",
    bullets: splitLines(formData.get("bullets")),
    skills: splitCsv(formData.get("skills")),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { factId, ...values } = parsed.data;

  const input = {
    kind: values.kind,
    title: values.title,
    organization: blankToNull(values.organization),
    startDate: blankToNull(values.startDate),
    endDate: values.isCurrent ? null : blankToNull(values.endDate),
    isCurrent: values.isCurrent,
    location: blankToNull(values.location),
    bullets: values.bullets,
    skills: values.skills,
  };

  if (factId) {
    const updated = await updateFact(user.id, factId, input);

    if (!updated) {
      return { status: "error", message: "That entry no longer exists." };
    }
  } else {
    await addFact(user.id, input);
  }

  const context = requestContextFrom(await headers());

  await recordAuditEvent({
    userId: user.id,
    action: factId
      ? "career_profile.fact_updated"
      : "career_profile.fact_added",
    recordType: "profile_fact",
    recordId: factId,
    requestId: context.requestId,
  });

  refreshCareerPages();

  return {
    status: "success",
    message: factId
      ? "Saved. Verify your profile again when the facts are right."
      : "Added to your profile.",
  };
}

const idSchema = z.object({ factId: z.uuid() });

export async function deleteFactAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const { user } = await requireSession();

  const parsed = idSchema.safeParse({ factId: formData.get("factId") });

  if (!parsed.success) {
    return { status: "error", message: "That entry no longer exists." };
  }

  const deleted = await deleteFact(user.id, parsed.data.factId);

  if (!deleted) {
    return { status: "error", message: "That entry no longer exists." };
  }

  const context = requestContextFrom(await headers());

  await recordAuditEvent({
    userId: user.id,
    action: "career_profile.fact_deleted",
    recordType: "profile_fact",
    recordId: parsed.data.factId,
    requestId: context.requestId,
  });

  refreshCareerPages();

  return { status: "success", message: "Entry removed." };
}

/**
 * Freezes the current facts into a snapshot. Application drafts are grounded in
 * the snapshot, not in whatever the facts happen to say later.
 */
export async function verifyCareerProfileAction(): Promise<FormState> {
  const { user } = await requireSession();

  try {
    const { profile } = await verifyCareerProfile(user.id);

    const context = requestContextFrom(await headers());

    await recordAuditEvent({
      userId: user.id,
      action: "career_profile.verified",
      recordType: "career_profile",
      recordId: profile.id,
      requestId: context.requestId,
      metadata: { revision: profile.currentRevision },
    });

    refreshCareerPages();

    return {
      status: "success",
      message: `Verified at revision ${profile.currentRevision}.`,
    };
  } catch (error) {
    if (error instanceof EmptyProfileError) {
      return { status: "error", message: error.message };
    }

    return {
      status: "error",
      message: "Your profile could not be verified. Try again.",
    };
  }
}
