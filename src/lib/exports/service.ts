import "server-only";

import {
  expectedFragments,
  failedChecks,
  lintDocx,
  lintPdf,
  lintPlainText,
  type AtsReport,
} from "@/lib/documents/ats";
import { renderCoverLetterDocx, renderResumeDocx } from "@/lib/documents/docx";
import { buildExportFileName } from "@/lib/documents/filename";
import { renderCoverLetterPdf, renderResumePdf } from "@/lib/documents/pdf";
import { renderDocumentText } from "@/lib/documents/text";
import {
  isCoverLetter,
  isTailoredResume,
  type ContactInfo,
  type ExportFormat,
  type ExportKind,
} from "@/lib/documents/types";
import type {
  CoverLetter,
  GroundingReport,
  TailoredResume,
} from "@/lib/generation/types";
import {
  getArtifact,
  type ArtifactContent,
} from "@/lib/repositories/artifacts";
import { recordAuditEvent } from "@/lib/repositories/audit";
import { getApplication } from "@/lib/repositories/applications";
import { getJobForUser } from "@/lib/repositories/jobs";
import { getProfile } from "@/lib/repositories/profiles";
import { rateLimit } from "@/lib/security/rate-limit";
import { buildUserKey, createDownloadUrl, putObject } from "@/lib/storage/blob";
import { isStorageConfigured } from "@/lib/env";

export const EXPORT_RATE_LIMIT = {
  limit: 30,
  windowMs: 60 * 60 * 1000,
} as const;

/** Signed export URLs live for five minutes (plan §35). */
export const EXPORT_URL_TTL_SECONDS = 5 * 60;

export const EXPORT_CONTENT_TYPES: Record<ExportFormat, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
  text: "text/plain; charset=utf-8",
};

export type ExportErrorCode =
  | "not_found"
  | "artifact_missing"
  | "export_blocked"
  | "rate_limited"
  | "render_failed"
  | "storage_unavailable";

export class ExportError extends Error {
  readonly code: ExportErrorCode;
  readonly blockingCount: number;
  readonly retryAfterSeconds: number;
  /** Internal diagnostic — never sent to the browser. */
  readonly detail: string | undefined;

  constructor(
    code: ExportErrorCode,
    options: {
      message: string;
      blockingCount?: number;
      retryAfterSeconds?: number;
      detail?: string;
    },
  ) {
    super(options.message);
    this.name = "ExportError";
    this.code = code;
    this.blockingCount = options.blockingCount ?? 0;
    this.retryAfterSeconds = options.retryAfterSeconds ?? 0;
    this.detail = options.detail;
  }
}

/** Per-user export quota, keyed by the session user id. */
export function consumeExportRateLimit(userId: string): {
  ok: boolean;
  remaining: number;
  retryAfterSeconds: number;
} {
  const result = rateLimit({
    key: `export:${userId}`,
    limit: EXPORT_RATE_LIMIT.limit,
    windowMs: EXPORT_RATE_LIMIT.windowMs,
  });

  return {
    ok: result.ok,
    remaining: result.remaining,
    retryAfterSeconds: Math.max(
      1,
      Math.ceil((result.resetAt - Date.now()) / 1000),
    ),
  };
}

export type ExportResult =
  | {
      mode: "text";
      text: string;
      fileName: string;
      contentType: string;
      sizeBytes: number;
      artifactId: string;
      revision: number;
      ats: AtsReport;
    }
  | {
      mode: "inline";
      bytes: Uint8Array;
      fileName: string;
      contentType: string;
      sizeBytes: number;
      artifactId: string;
      revision: number;
      ats: AtsReport;
    }
  | {
      mode: "signed_url";
      url: string;
      fileName: string;
      contentType: string;
      sizeBytes: number;
      expiresAt: string;
      expiresInSeconds: number;
      artifactId: string;
      revision: number;
      ats: AtsReport;
    };

export type ExportArtifactInput = {
  userId: string;
  userEmail: string;
  userName?: string | null;
  applicationId: string;
  kind: ExportKind;
  format: ExportFormat;
  requestId?: string;
};

function buildContact(input: {
  fullName: string | null;
  email: string;
  phone: string | null;
  location: string | null;
  links: Record<string, string>;
}): ContactInfo {
  const links = Object.values(input.links ?? {})
    .filter(
      (value): value is string =>
        typeof value === "string" && value.trim().length > 0,
    )
    .map((value) => value.trim());

  return {
    fullName: input.fullName?.trim() || "Candidate",
    email: input.email,
    phone: input.phone?.trim() || null,
    location: input.location?.trim() || null,
    links,
  };
}

function assertExportable(report: GroundingReport): void {
  if (!report.canExport || report.blockingCount > 0) {
    const count = Math.max(report.blockingCount, 1);
    throw new ExportError("export_blocked", {
      blockingCount: count,
      message: `${count} claim${count === 1 ? "" : "s"} cannot be verified. Fix ${count === 1 ? "it" : "them"} before exporting.`,
    });
  }
}

async function auditExport(input: {
  userId: string;
  artifactId: string;
  applicationId: string;
  kind: ExportKind;
  format: ExportFormat;
  revision: number;
  mode: "text" | "inline" | "signed_url";
  sizeBytes: number;
  requestId?: string;
}): Promise<void> {
  await recordAuditEvent({
    userId: input.userId,
    action: "artifact.exported",
    recordType: "application_artifact",
    recordId: input.artifactId,
    metadata: {
      applicationId: input.applicationId,
      kind: input.kind,
      format: input.format,
      revision: input.revision,
      mode: input.mode,
      sizeBytes: input.sizeBytes,
    },
    requestId: input.requestId,
  });
}

function contentForKind(
  kind: ExportKind,
  content: ArtifactContent,
): TailoredResume | CoverLetter {
  if (kind === "cv") {
    if (!isTailoredResume(content)) {
      throw new ExportError("render_failed", {
        message: "The resume could not be prepared for export.",
        detail: "Resume artifact content is not a TailoredResume.",
      });
    }
    return content;
  }

  if (!isCoverLetter(content)) {
    throw new ExportError("render_failed", {
      message: "The cover letter could not be prepared for export.",
      detail: "Cover letter artifact content is not a CoverLetter.",
    });
  }

  return content;
}

/**
 * Renders the latest revision of one artifact and returns either copyable
 * text, inline bytes (when object storage is not configured), or a 5-minute
 * signed URL for the stored private file.
 *
 * Order matters: authorization first, then the grounding gate, then render,
 * then ATS lint, then storage, then audit.
 */
export async function exportApplicationArtifact(
  input: ExportArtifactInput,
): Promise<ExportResult> {
  // Authorization first: someone else's application is indistinguishable from
  // one that does not exist.
  const application = await getApplication(input.userId, input.applicationId);
  if (!application) {
    throw new ExportError("not_found", {
      message: "That application could not be found.",
    });
  }

  const quota = consumeExportRateLimit(input.userId);
  if (!quota.ok) {
    throw new ExportError("rate_limited", {
      message: "Too many exports. Try again later.",
      retryAfterSeconds: quota.retryAfterSeconds,
    });
  }

  const artifact = await getArtifact(application.id, input.kind);
  if (!artifact) {
    throw new ExportError("artifact_missing", {
      message:
        input.kind === "cv"
          ? "Generate a resume before exporting."
          : "Generate a cover letter before exporting.",
    });
  }

  assertExportable(artifact.groundingReport);

  const profile = await getProfile(input.userId);
  if (profile?.deletedAt) {
    throw new ExportError("not_found", {
      message: "That application could not be found.",
    });
  }

  const job = await getJobForUser(input.userId, application.jobId);
  const contact = buildContact({
    fullName: profile?.fullName ?? input.userName ?? null,
    email: input.userEmail,
    phone: profile?.phone ?? null,
    location: profile?.location ?? null,
    links: profile?.links ?? {},
  });

  const content = contentForKind(input.kind, artifact.content);
  const { fragments, headings } = expectedFragments({ content, contact });
  const fileName = buildExportFileName({
    fullName: contact.fullName,
    kind: input.kind,
    company: job?.company ?? null,
    format: input.format,
  });

  if (input.format === "text") {
    const text = renderDocumentText({ content, contact });
    const ats = lintPlainText({ text, fragments, headings });
    if (!ats.ok) {
      throw new ExportError("render_failed", {
        message: "The document could not be prepared for export.",
        detail: `ATS lint failed: ${failedChecks(ats)}`,
      });
    }

    const sizeBytes = Buffer.byteLength(text, "utf8");
    await auditExport({
      userId: input.userId,
      artifactId: artifact.id,
      applicationId: application.id,
      kind: input.kind,
      format: input.format,
      revision: artifact.revision,
      mode: "text",
      sizeBytes,
      requestId: input.requestId,
    });

    return {
      mode: "text",
      text,
      fileName,
      contentType: EXPORT_CONTENT_TYPES.text,
      sizeBytes,
      artifactId: artifact.id,
      revision: artifact.revision,
      ats,
    };
  }

  let rendered: Buffer;
  try {
    if (input.format === "docx") {
      rendered =
        input.kind === "cv"
          ? await renderResumeDocx(content as TailoredResume, contact)
          : await renderCoverLetterDocx(content as CoverLetter, contact);
    } else {
      rendered =
        input.kind === "cv"
          ? await renderResumePdf(content as TailoredResume, contact)
          : await renderCoverLetterPdf(content as CoverLetter, contact);
    }
  } catch (error) {
    throw new ExportError("render_failed", {
      message: "The document could not be prepared for export.",
      detail:
        error instanceof Error ? error.message : "Unknown render failure.",
    });
  }

  const bytes = new Uint8Array(rendered);
  const ats =
    input.format === "docx"
      ? await lintDocx({ bytes, fragments, headings })
      : await lintPdf({ bytes, fragments, headings });

  if (!ats.ok) {
    throw new ExportError("render_failed", {
      message: "The document could not be prepared for export.",
      detail: `ATS lint failed: ${failedChecks(ats)}`,
    });
  }

  const contentType = EXPORT_CONTENT_TYPES[input.format];
  const sizeBytes = bytes.byteLength;

  if (isStorageConfigured) {
    let url: string;

    try {
      const key = buildUserKey(input.userId, fileName);
      await putObject({
        userId: input.userId,
        key,
        body: bytes,
        contentType,
      });

      url = await createDownloadUrl({
        userId: input.userId,
        key,
        expiresIn: EXPORT_URL_TTL_SECONDS,
      });
    } catch (error) {
      throw new ExportError("storage_unavailable", {
        message:
          "The export could not be saved to file storage. Try again in a moment.",
        detail:
          error instanceof Error ? error.message : "Unknown storage failure.",
      });
    }

    await auditExport({
      userId: input.userId,
      artifactId: artifact.id,
      applicationId: application.id,
      kind: input.kind,
      format: input.format,
      revision: artifact.revision,
      mode: "signed_url",
      sizeBytes,
      requestId: input.requestId,
    });

    return {
      mode: "signed_url",
      url,
      fileName,
      contentType,
      sizeBytes,
      expiresAt: new Date(
        Date.now() + EXPORT_URL_TTL_SECONDS * 1000,
      ).toISOString(),
      expiresInSeconds: EXPORT_URL_TTL_SECONDS,
      artifactId: artifact.id,
      revision: artifact.revision,
      ats,
    };
  }

  await auditExport({
    userId: input.userId,
    artifactId: artifact.id,
    applicationId: application.id,
    kind: input.kind,
    format: input.format,
    revision: artifact.revision,
    mode: "inline",
    sizeBytes,
    requestId: input.requestId,
  });

  return {
    mode: "inline",
    bytes,
    fileName,
    contentType,
    sizeBytes,
    artifactId: artifact.id,
    revision: artifact.revision,
    ats,
  };
}
