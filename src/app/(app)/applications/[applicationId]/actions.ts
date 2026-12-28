"use server";

import { revalidatePath } from "next/cache";

import {
  generateCoverLetter,
  generateResume,
  revalidateDocument,
} from "@/lib/generation/service";
import {
  consumeGenerationQuota,
  generationQuotaMessage,
} from "@/lib/generation/quota";
import type {
  AnswerDraft,
  CoverLetter,
  GroundingReport,
  TailoredResume,
} from "@/lib/generation/types";
import { transitionApplicationStatus } from "@/lib/applications/service";
import { getFitAnalysisForJob } from "@/lib/repositories/fit";
import { getArtifact, saveArtifact } from "@/lib/repositories/artifacts";
import { recordAuditEvent } from "@/lib/repositories/audit";
import {
  InvalidStatusTransitionError,
  getApplication,
  updateApplicationNotes,
} from "@/lib/repositories/applications";
import { requestContextFrom } from "@/lib/security/request";
import { requireSession } from "@/lib/session";
import { headers } from "next/headers";
import { z } from "zod";

import type { FormState } from "../../form-state";

/* ==========================================================================
   Shared loading — authorization first, then data (plan §9)
   ========================================================================== */

type WorkspaceLoad = {
  userId: string;
  applicationId: string;
  jobId: string;
  jobTitle: string;
  jobDescription: string;
  candidateName: string;
  facts: Parameters<typeof generateResume>[0]["facts"];
  analysis: Parameters<typeof generateResume>[0]["analysis"];
};

async function loadWorkspace(
  applicationId: string,
): Promise<WorkspaceLoad | { error: string }> {
  const { user } = await requireSession();

  // Authorization first: someone else's application returns not-found.
  const application = await getApplication(user.id, applicationId);
  if (!application) {
    return { error: "That application could not be found." };
  }

  const fit = await getFitAnalysisForJob(user.id, application.jobId);
  if (fit.state === "not-found") {
    return { error: "That job could not be found." };
  }
  if (fit.state === "profile-not-ready") {
    return {
      error:
        fit.reason === "empty"
          ? "Add and verify your career profile facts before generating."
          : "Verify your career profile before generating.",
    };
  }

  return {
    userId: user.id,
    applicationId,
    jobId: fit.job.id,
    jobTitle: fit.job.title,
    jobDescription: fit.job.descriptionText ?? "",
    candidateName: user.name ?? "the candidate",
    facts: fit.facts,
    analysis: fit.analysis,
  };
}

function workspaceError(load: WorkspaceLoad | { error: string }): FormState {
  if ("error" in load) return { status: "error", message: load.error };
  return { status: "error", message: "Something went wrong." };
}

function isLoad(
  load: WorkspaceLoad | { error: string },
): load is WorkspaceLoad {
  return !("error" in load);
}

async function audit(
  userId: string,
  action: string,
  recordId: string,
): Promise<void> {
  const context = requestContextFrom(await headers());
  await recordAuditEvent({
    userId,
    action,
    recordType: "application_artifact",
    recordId,
    requestId: context.requestId,
  });
}

function refreshWorkspace(applicationId: string): void {
  revalidatePath(`/applications/${applicationId}`);
  revalidatePath("/applications");
}

/* ==========================================================================
   Generate actions
   ========================================================================== */

const generateSchema = z.object({
  applicationId: z.uuid(),
  kind: z.enum(["cv", "cover_letter"]),
});

export async function generateArtifactAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = generateSchema.safeParse({
    applicationId: formData.get("applicationId"),
    kind: formData.get("kind"),
  });
  if (!parsed.success) {
    return { status: "error", message: "That application could not be found." };
  }

  const load = await loadWorkspace(parsed.data.applicationId);
  if (!isLoad(load)) return workspaceError(load);

  // Per-user quota is checked after authorization so another account can
  // never consume this user's budget.
  const quota = consumeGenerationQuota(load.userId);
  if (!quota.ok) {
    return {
      status: "error",
      message: generationQuotaMessage(quota.retryAfterSeconds),
    };
  }

  // 90-second budget for the whole generation (plan §23).
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 90_000);

  try {
    const context = {
      jobTitle: load.jobTitle,
      jobDescription: load.jobDescription,
      facts: load.facts,
      analysis: load.analysis,
      candidateName: load.candidateName,
      signal: controller.signal,
    };

    const result =
      parsed.data.kind === "cv"
        ? await generateResume(context)
        : await generateCoverLetter(context);

    const artifact = await saveArtifact(
      load.applicationId,
      parsed.data.kind,
      "json",
      result.content,
      result.groundingReport,
    );

    await audit(load.userId, "artifact.generated", artifact.id);
    refreshWorkspace(load.applicationId);

    if (!result.groundingReport.canExport) {
      return {
        status: "error",
        message: `Draft created, but ${result.groundingReport.blockingCount} claim${result.groundingReport.blockingCount === 1 ? "" : "s"} could not be verified. Review the highlighted lines before exporting.`,
      };
    }

    return {
      status: "success",
      message: result.repaired
        ? "Draft created and corrected. Review it before exporting."
        : "Draft created. Every claim is backed by your verified facts.",
    };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return {
        status: "error",
        message:
          "Generation took too long and was stopped. Nothing was saved. Try again.",
      };
    }
    // LLM errors surface as plain messages — never a stack trace (plan §23).
    const message =
      error instanceof Error &&
      /fixture|provider|rate|refus/i.test(error.message)
        ? "AI is temporarily unavailable. Nothing was saved. You can retry or write the section manually."
        : "Generation failed. Nothing was saved. Try again, or write it manually.";
    return { status: "error", message };
  } finally {
    clearTimeout(timeout);
  }
}

/* ==========================================================================
   Edit actions — persist and re-validate (plan §34)
   ========================================================================== */

const editSchema = z.object({
  applicationId: z.uuid(),
  kind: z.enum(["cv", "cover_letter", "answer"]),
  content: z.string().min(1).max(200_000),
  /** The revision this edit was based on — detects concurrent edits. */
  baseRevision: z.coerce.number().int().min(0),
});

/**
 * Persist an edited artifact. The edited JSON is re-validated against the
 * verified facts; a blocking report disables export until fixed. If the
 * document changed since the edit began (another tab), the save is rejected
 * so no one's work is silently overwritten.
 */
export async function saveArtifactEditAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = editSchema.safeParse({
    applicationId: formData.get("applicationId"),
    kind: formData.get("kind"),
    content: formData.get("content"),
    baseRevision: formData.get("baseRevision") ?? 0,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message:
        "The edit could not be read. Copy your text somewhere safe and try again.",
    };
  }

  const load = await loadWorkspace(parsed.data.applicationId);
  if (!isLoad(load)) return workspaceError(load);

  // Conflict handling: someone (another tab, a regeneration) saved while
  // this edit was open. Refuse rather than overwrite their work.
  const current = await getArtifact(load.applicationId, parsed.data.kind);
  const currentRevision = current?.revision ?? 0;
  if (currentRevision !== parsed.data.baseRevision) {
    return {
      status: "error",
      message:
        "This document changed in another tab while you were editing. Your text was not saved — copy it somewhere safe, reload, then reapply your changes.",
    };
  }

  let content: TailoredResume | CoverLetter | AnswerDraft;
  try {
    content = JSON.parse(parsed.data.content);
  } catch {
    return {
      status: "error",
      message:
        "The document is not valid JSON right now. Your text was not saved.",
    };
  }

  const report: GroundingReport = revalidateDocument(
    content,
    load.facts,
    load.analysis,
  );

  const artifact = await saveArtifact(
    load.applicationId,
    parsed.data.kind,
    "json",
    content,
    report,
  );

  await audit(load.userId, "artifact.edited", artifact.id);
  refreshWorkspace(load.applicationId);

  if (!report.canExport) {
    return {
      status: "error",
      message: `Saved, but ${report.blockingCount} claim${report.blockingCount === 1 ? "" : "s"} are not backed by your verified facts. Export stays disabled until they are fixed.`,
    };
  }

  return {
    status: "success",
    message: "Saved. Every claim is backed by your verified facts.",
  };
}

/* ==========================================================================
   Tracker actions — status state machine and notes (plan §35)
   ========================================================================== */

const statusSchema = z.object({
  applicationId: z.uuid(),
  status: z.enum([
    "saved",
    "preparing",
    "ready",
    "applied",
    "interview",
    "offer",
    "rejected",
    "withdrawn",
  ]),
});

export async function updateApplicationStatusAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = statusSchema.safeParse({
    applicationId: formData.get("applicationId"),
    status: formData.get("status"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "That status change could not be read. Reload and try again.",
    };
  }

  const { user } = await requireSession();
  const context = requestContextFrom(await headers());

  try {
    const updated = await transitionApplicationStatus({
      userId: user.id,
      applicationId: parsed.data.applicationId,
      status: parsed.data.status,
      requestId: context.requestId,
    });

    if (!updated) {
      return {
        status: "error",
        message: "That application could not be found.",
      };
    }

    revalidatePath(`/applications/${parsed.data.applicationId}`);
    revalidatePath("/applications");

    return {
      status: "success",
      message:
        parsed.data.status === "applied"
          ? "Marked as applied. The date was recorded."
          : "Status updated.",
    };
  } catch (error) {
    if (error instanceof InvalidStatusTransitionError) {
      return { status: "error", message: error.message };
    }

    return {
      status: "error",
      message: "The status could not be updated. Try again.",
    };
  }
}

const notesSchema = z.object({
  applicationId: z.uuid(),
  notes: z.string().max(2000),
});

export async function updateApplicationNotesAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = notesSchema.safeParse({
    applicationId: formData.get("applicationId"),
    notes: formData.get("notes") ?? "",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Notes can be up to 2,000 characters.",
    };
  }

  const { user } = await requireSession();
  const updated = await updateApplicationNotes(
    user.id,
    parsed.data.applicationId,
    parsed.data.notes,
  );

  if (!updated) {
    return { status: "error", message: "That application could not be found." };
  }

  revalidatePath(`/applications/${parsed.data.applicationId}`);
  revalidatePath("/applications");

  return { status: "success", message: "Notes saved." };
}
