"use client";

import * as React from "react";
import { useActionState, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Mail,
  Pencil,
  RefreshCw,
  Save,
  Sparkles,
  X,
} from "lucide-react";

import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { EvidenceChip } from "@/components/domain/evidence-chip";
import type {
  AnswerDraft,
  Claim,
  CoverLetter,
  GroundingReport,
  TailoredResume,
} from "@/lib/generation/types";

import { initialFormState } from "../../form-state";
import { generateArtifactAction, saveArtifactEditAction } from "./actions";

/* ==========================================================================
   Serialized props (server → client)
   ========================================================================== */

type FactView = {
  id: string;
  kind: string;
  title: string;
  organization: string | null;
  startDate: string | null;
  endDate: string | null;
  isCurrent: boolean;
  location: string | null;
  description: string | null;
  bullets: string[];
  skills: string[];
  sourceQuote: string | null;
};

type ArtifactView = {
  id: string;
  content: TailoredResume | CoverLetter | AnswerDraft;
  groundingReport: GroundingReport;
  revision: number;
};

type HistoryEntry = {
  revision: number;
  createdAt: string;
  canExport: boolean;
};

type JobView = {
  id: string;
  title: string;
  company: string | null;
  location: string | null;
  description: string;
};

export type GenerationWorkspaceProps = {
  applicationId: string;
  applicationStatus: string;
  job: JobView;
  profileReady: boolean;
  facts: FactView[];
  cvArtifact: ArtifactView | null;
  letterArtifact: ArtifactView | null;
  history: Record<"cv" | "cover_letter", HistoryEntry[]>;
};

/* ==========================================================================
   Helpers
   ========================================================================== */

function isResume(
  content: TailoredResume | CoverLetter | AnswerDraft,
): content is TailoredResume {
  return "headline" in content;
}

function isLetter(
  content: TailoredResume | CoverLetter | AnswerDraft,
): content is CoverLetter {
  return "paragraphs" in content;
}

/** Flatten a document into editable claims with their section context. */
type FlatClaim = {
  claim: Claim;
  /** Where it lives: "headline" | "summary" | "skills" | section index. */
  location:
    | { type: "headline" }
    | { type: "summary" }
    | { type: "skills" }
    | { type: "section"; index: number; itemIndex: number };
};

function flattenClaims(content: TailoredResume | CoverLetter): FlatClaim[] {
  const flat: FlatClaim[] = [];
  if (isResume(content)) {
    flat.push({ claim: content.headline, location: { type: "headline" } });
    if (content.summary) {
      flat.push({ claim: content.summary, location: { type: "summary" } });
    }
    content.sections.forEach((section, index) => {
      section.items.forEach((claim, itemIndex) => {
        flat.push({
          claim,
          location: { type: "section", index, itemIndex },
        });
      });
    });
    content.skills.forEach((claim) => {
      flat.push({ claim, location: { type: "skills" } });
    });
  } else {
    content.paragraphs.forEach((claim, index) => {
      flat.push({
        claim,
        location: { type: "section", index, itemIndex: 0 },
      });
    });
  }
  return flat;
}

function issueByClaimIndex(
  report: GroundingReport,
): Map<number, GroundingReport["issues"]> {
  const map = new Map<number, GroundingReport["issues"]>();
  for (const issue of report.issues) {
    const list = map.get(issue.claimIndex) ?? [];
    list.push(issue);
    map.set(issue.claimIndex, list);
  }
  return map;
}

const KIND_LABELS: Record<string, string> = {
  skill: "Skill",
  experience: "Experience",
  education: "Education",
  certification: "Certification",
  language: "Language",
  project: "Project",
  achievement: "Achievement",
  other: "Fact",
};

type ExportFormat = "docx" | "pdf" | "text";

type ExportFeedback = {
  status: "idle" | "loading" | "success" | "error";
  format?: ExportFormat;
  message?: string;
  url?: string;
  fileName?: string;
};

function fileNameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const match = /filename="?([^";]+)"?/i.exec(header);
  return match?.[1] ?? null;
}

/* ==========================================================================
   Evidence viewer (click a claim → see cited facts)
   ========================================================================== */

function EvidenceViewer({
  claim,
  facts,
  onClose,
}: {
  claim: Claim;
  facts: FactView[];
  onClose: () => void;
}) {
  const cited = claim.evidenceFactIds
    .map((id) => facts.find((f) => f.id === id))
    .filter((f): f is FactView => Boolean(f));

  return (
    <Card className="border-accent-300 bg-accent-25 sticky top-4">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-sm">Evidence</CardTitle>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close evidence"
            className="text-muted hover:text-ink-900 rounded-sm p-1"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
        <CardDescription className="text-xs">“{claim.text}”</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {cited.length === 0 ? (
          <Alert tone="danger" title="No cited evidence">
            This claim does not cite any verified fact. Edit it to cite one, or
            remove it.
          </Alert>
        ) : (
          cited.map((fact) => (
            <div key={fact.id} className="border-line rounded-md border p-3">
              <div className="flex items-center gap-2">
                <Badge variant="neutral">
                  {KIND_LABELS[fact.kind] ?? fact.kind}
                </Badge>
                <span className="text-ink-950 text-sm font-medium">
                  {fact.title}
                </span>
              </div>
              {fact.organization ? (
                <p className="text-muted mt-1 text-xs">{fact.organization}</p>
              ) : null}
              {fact.startDate || fact.endDate ? (
                <p className="text-data text-muted mt-0.5 font-mono text-xs">
                  {fact.startDate ?? "?"} –{" "}
                  {fact.isCurrent ? "current" : (fact.endDate ?? "?")}
                </p>
              ) : null}
              {fact.sourceQuote ? (
                <blockquote className="border-line text-muted mt-2 border-l-2 pl-2 text-xs italic">
                  “{fact.sourceQuote}”
                </blockquote>
              ) : null}
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}

/* ==========================================================================
   Grounding report — blocking issues above the fold
   ========================================================================== */

function GroundingBanner({ report }: { report: GroundingReport }) {
  if (report.canExport && report.advisoryCount === 0) {
    return (
      <Alert tone="success" title="All claims verified">
        Every claim is backed by a verified fact. This document is ready to
        export.
      </Alert>
    );
  }

  if (!report.canExport) {
    return (
      <Alert
        tone="danger"
        title={`${report.blockingCount} claim${report.blockingCount === 1 ? "" : "s"} cannot be verified`}
      >
        <p>
          Export is disabled until these are fixed. Edit the claim to cite a
          verified fact, or remove it.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {report.issues
            .filter((i) => i.severity === "blocking")
            .slice(0, 6)
            .map((issue, i) => (
              <li key={`${issue.code}-${i}`}>
                <span className="font-medium">{issue.message}</span>{" "}
                <span className="text-muted">“{issue.claimText}”</span>
              </li>
            ))}
        </ul>
      </Alert>
    );
  }

  return (
    <Alert
      tone="warning"
      title={`${report.advisoryCount} suggestion${report.advisoryCount === 1 ? "" : "s"}`}
    >
      <p>Export is allowed — these are optional improvements.</p>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {report.issues
          .filter((i) => i.severity === "advisory")
          .slice(0, 6)
          .map((issue, i) => (
            <li key={`${issue.code}-${i}`}>{issue.message}</li>
          ))}
      </ul>
    </Alert>
  );
}

/* ==========================================================================
   Claim row (view + edit)
   ========================================================================== */

function ClaimRow({
  claim,
  issues,
  facts,
  editing,
  onEditClaim,
  onShowEvidence,
}: {
  claim: Claim;
  issues: GroundingReport["issues"];
  facts: FactView[];
  editing: boolean;
  onEditClaim: (next: Claim) => void;
  onShowEvidence: (claim: Claim) => void;
}) {
  const blocking = issues.filter((i) => i.severity === "blocking");

  if (editing) {
    return (
      <div className="space-y-2">
        <textarea
          value={claim.text}
          onChange={(event) =>
            onEditClaim({ ...claim, text: event.target.value })
          }
          rows={2}
          className="border-line bg-surface focus:border-accent w-full rounded-md border px-3 py-2 text-sm focus:outline-none"
          aria-label="Claim text"
        />
        <div className="flex flex-wrap gap-2">
          {facts.map((fact) => {
            const cited = claim.evidenceFactIds.includes(fact.id);
            return (
              <button
                key={fact.id}
                type="button"
                onClick={() =>
                  onEditClaim({
                    ...claim,
                    evidenceFactIds: cited
                      ? claim.evidenceFactIds.filter((id) => id !== fact.id)
                      : [...claim.evidenceFactIds, fact.id],
                  })
                }
                aria-pressed={cited}
                className={
                  cited
                    ? "border-accent bg-accent-50 text-accent-800 rounded-sm border px-2 py-1 text-xs"
                    : "border-line text-muted hover:border-ink-300 rounded-sm border px-2 py-1 text-xs"
                }
              >
                {cited ? "✓ " : "+ "}
                {fact.title}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="group relative">
      <button
        type="button"
        onClick={() => onShowEvidence(claim)}
        className="hover:bg-paper-50 w-full rounded-sm px-2 py-1.5 text-left"
      >
        <span
          className={
            blocking.length > 0
              ? "text-ink-900 border-danger-300 border-b-2 border-dashed"
              : "text-ink-900"
          }
        >
          {claim.text}
        </span>
        {claim.evidenceFactIds.length > 0 ? (
          <span className="ml-1 inline-flex translate-y-0.5">
            <EvidenceChip
              source={`${claim.evidenceFactIds.length} fact${claim.evidenceFactIds.length === 1 ? "" : "s"}`}
            />
          </span>
        ) : null}
      </button>
      {blocking.length > 0 ? (
        <p className="text-danger-700 mt-1 px-2 text-xs" role="alert">
          {blocking[0].message}
        </p>
      ) : null}
    </div>
  );
}

/* ==========================================================================
   Document renderer
   ========================================================================== */

function DocumentView({
  content,
  facts,
  report,
  editing,
  onChange,
  onShowEvidence,
}: {
  content: TailoredResume | CoverLetter;
  facts: FactView[];
  report: GroundingReport | null;
  editing: boolean;
  onChange: (next: TailoredResume | CoverLetter) => void;
  onShowEvidence: (claim: Claim) => void;
}) {
  const flat = flattenClaims(content);
  const issuesByIndex = report ? issueByClaimIndex(report) : new Map();
  // The flattened traversal order matches the validator's claim order.
  const issuesFor = (flatIndex: number) => issuesByIndex.get(flatIndex) ?? [];

  const updateClaim = (index: number, next: Claim) => {
    const target = flat[index];
    if (!target) return;

    if (isResume(content)) {
      const loc = target.location;
      if (loc.type === "headline") {
        onChange({ ...content, headline: next });
      } else if (loc.type === "summary") {
        onChange({ ...content, summary: next });
      } else if (loc.type === "skills") {
        const skills = [...content.skills];
        const skillIndex = flat
          .filter((f) => f.location.type === "skills")
          .findIndex((f) => f.claim === target.claim);
        if (skillIndex >= 0) {
          skills[skillIndex] = next;
          onChange({ ...content, skills });
        }
      } else if (loc.type === "section") {
        const sections = content.sections.map((s, i) =>
          i === loc.index
            ? {
                ...s,
                items: s.items.map((item, j) =>
                  j === loc.itemIndex ? next : item,
                ),
              }
            : s,
        );
        onChange({ ...content, sections });
      }
    } else {
      const paragraphIndex =
        target.location.type === "section" ? target.location.index : 0;
      const paragraphs = content.paragraphs.map((p, i) =>
        i === paragraphIndex ? next : p,
      );
      onChange({ ...content, paragraphs });
    }
  };

  const moveSection = (index: number, direction: -1 | 1) => {
    if (!isResume(content)) return;
    const sections = [...content.sections];
    const target = index + direction;
    if (target < 0 || target >= sections.length) return;
    [sections[index], sections[target]] = [sections[target], sections[index]];
    onChange({ ...content, sections });
  };

  // Flat indices matching the validator's claim traversal order.
  const resume = isResume(content) ? content : null;
  const summaryOffset = resume?.summary ? 2 : 1; // headline (+ summary)
  const sectionStart = (index: number) =>
    summaryOffset +
    (resume
      ? resume.sections
          .slice(0, index)
          .reduce((sum, section) => sum + section.items.length, 0)
      : 0);
  const skillsStart =
    summaryOffset +
    (resume
      ? resume.sections.reduce((sum, section) => sum + section.items.length, 0)
      : 0);

  return (
    <div className="space-y-5">
      {isResume(content) ? (
        <>
          <div>
            <p className="text-muted mb-1 text-xs font-medium tracking-wide uppercase">
              Headline
            </p>
            <ClaimRow
              claim={content.headline}
              issues={issuesFor(0)}
              facts={facts}
              editing={editing}
              onEditClaim={(next) => updateClaim(0, next)}
              onShowEvidence={onShowEvidence}
            />
          </div>
          {content.summary ? (
            <div>
              <p className="text-muted mb-1 text-xs font-medium tracking-wide uppercase">
                Summary
              </p>
              <ClaimRow
                claim={content.summary}
                issues={issuesFor(1)}
                facts={facts}
                editing={editing}
                onEditClaim={(next) => updateClaim(1, next)}
                onShowEvidence={onShowEvidence}
              />
            </div>
          ) : null}
          {content.sections.map((section, index) => (
            <div
              key={`${section.heading}-${index}`}
              className="border-line border-t pt-4"
            >
              <div className="mb-2 flex items-center justify-between gap-2">
                <p className="text-ink-950 text-sm font-semibold">
                  {section.heading}
                </p>
                {editing ? (
                  <span className="flex gap-1">
                    <button
                      type="button"
                      aria-label={`Move ${section.heading} up`}
                      disabled={index === 0}
                      onClick={() => moveSection(index, -1)}
                      className="text-muted hover:text-ink-900 disabled:opacity-30"
                    >
                      <ArrowUp className="size-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${section.heading} down`}
                      disabled={index === content.sections.length - 1}
                      onClick={() => moveSection(index, 1)}
                      className="text-muted hover:text-ink-900 disabled:opacity-30"
                    >
                      <ArrowDown className="size-4" aria-hidden="true" />
                    </button>
                  </span>
                ) : null}
              </div>
              <div className="space-y-1">
                {section.items.map((claim, itemIndex) => (
                  <ClaimRow
                    key={`${itemIndex}-${claim.text.slice(0, 24)}`}
                    claim={claim}
                    issues={issuesFor(sectionStart(index) + itemIndex)}
                    facts={facts}
                    editing={editing}
                    onEditClaim={(next) =>
                      updateClaim(sectionStart(index) + itemIndex, next)
                    }
                    onShowEvidence={onShowEvidence}
                  />
                ))}
              </div>
            </div>
          ))}
          <div className="border-line border-t pt-4">
            <p className="text-muted mb-2 text-xs font-medium tracking-wide uppercase">
              Skills
            </p>
            <div className="flex flex-wrap gap-2">
              {content.skills.map((claim, skillIndex) => (
                <ClaimRow
                  key={`${skillIndex}-${claim.text}`}
                  claim={claim}
                  issues={issuesFor(skillsStart + skillIndex)}
                  facts={facts}
                  editing={editing}
                  onEditClaim={(next) => {
                    const skills = content.skills.map((s, i) =>
                      i === skillIndex ? next : s,
                    );
                    onChange({ ...content, skills });
                  }}
                  onShowEvidence={onShowEvidence}
                />
              ))}
            </div>
          </div>
        </>
      ) : (
        <>
          <p className="text-muted text-sm">{content.greeting}</p>
          <div className="space-y-3">
            {content.paragraphs.map((claim, index) => (
              <ClaimRow
                key={`${index}-${claim.text.slice(0, 24)}`}
                claim={claim}
                issues={issuesFor(index)}
                facts={facts}
                editing={editing}
                onEditClaim={(next) => {
                  const paragraphs = content.paragraphs.map((p, i) =>
                    i === index ? next : p,
                  );
                  onChange({ ...content, paragraphs });
                }}
                onShowEvidence={onShowEvidence}
              />
            ))}
          </div>
          <p className="text-muted text-sm">{content.closing}</p>
        </>
      )}
    </div>
  );
}

/* ==========================================================================
   Main workspace
   ========================================================================== */

export function GenerationWorkspace({
  applicationId,
  job,
  profileReady,
  facts,
  cvArtifact,
  letterArtifact,
  history,
}: GenerationWorkspaceProps) {
  const [cvState, cvAction, cvPending] = useActionState(
    generateArtifactAction,
    initialFormState,
  );
  const [letterState, letterAction, letterPending] = useActionState(
    generateArtifactAction,
    initialFormState,
  );
  const [editState, editAction, editPending] = useActionState(
    saveArtifactEditAction,
    initialFormState,
  );

  const [activeTab, setActiveTab] = useState<"cv" | "cover_letter">("cv");
  const [editing, setEditing] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<ExportFeedback>({
    status: "idle",
  });
  const [baseRevision, setBaseRevision] = useState(0);
  const [draft, setDraft] = React.useState<TailoredResume | CoverLetter | null>(
    null,
  );
  const [selectedClaim, setSelectedClaim] = React.useState<Claim | null>(null);

  // When a save completes successfully, leave edit mode so the fresh
  // revision shows. Adjusting state during render (React's documented
  // "storing information from previous renders" pattern) avoids an effect.
  const [prevEditState, setPrevEditState] = React.useState(editState);
  if (editState !== prevEditState) {
    setPrevEditState(editState);
    if (editState.status === "success") {
      setDraft(null);
      setEditing(false);
    }
  }

  // Warn before closing the tab with unsaved edits (plan §23 — no silent
  // data loss).
  React.useEffect(() => {
    if (!editing) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [editing]);

  const artifact = activeTab === "cv" ? cvArtifact : letterArtifact;
  const generateState = activeTab === "cv" ? cvState : letterState;

  const content =
    draft ??
    (artifact && (isResume(artifact.content) || isLetter(artifact.content))
      ? artifact.content
      : null);

  const report = artifact?.groundingReport ?? null;

  const startEditing = () => {
    if (content) setDraft(structuredClone(content));
    setBaseRevision(artifact?.revision ?? 0);
    setSelectedClaim(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    setDraft(null);
    setEditing(false);
  };

  const documentForm = React.useRef<HTMLFormElement>(null);

  const submitEdit = () => {
    if (!content) return;
    // The form's hidden input is kept in sync below; submit programmatically.
    documentForm.current?.requestSubmit();
  };

  const exportBusy = exportFeedback.status === "loading";

  const runExport = async (format: ExportFormat) => {
    if (!artifact || !report?.canExport || exportBusy) return;

    setExportFeedback({ status: "loading", format });

    try {
      const response = await fetch(
        `/api/applications/${applicationId}/export`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: activeTab, format }),
        },
      );

      const contentType = response.headers.get("content-type") ?? "";

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;

        setExportFeedback({
          status: "error",
          format,
          message: data?.message ?? "Export failed. Try again.",
        });
        return;
      }

      if (format === "text") {
        const data = (await response.json()) as {
          text: string;
          fileName: string;
        };

        try {
          await navigator.clipboard.writeText(data.text);
        } catch {
          setExportFeedback({
            status: "error",
            format,
            message:
              "Copy was blocked by your browser. Select the document text and copy it manually.",
          });
          return;
        }

        setExportFeedback({
          status: "success",
          format,
          message: "Copied as plain text.",
          fileName: data.fileName,
        });
        return;
      }

      if (contentType.includes("application/json")) {
        const data = (await response.json()) as {
          mode?: string;
          url?: string;
          fileName?: string;
        };

        if (data.mode === "signed_url" && data.url) {
          setExportFeedback({
            status: "success",
            format,
            fileName: data.fileName,
            url: data.url,
            message: `Download ready${data.fileName ? `: ${data.fileName}` : ""}. This link expires in 5 minutes.`,
          });
          window.open(data.url, "_blank", "noopener,noreferrer");
          return;
        }

        setExportFeedback({
          status: "error",
          format,
          message: "Export returned an unexpected response. Try again.",
        });
        return;
      }

      const blob = await response.blob();
      const fileName =
        fileNameFromDisposition(response.headers.get("content-disposition")) ??
        `export.${format}`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      setExportFeedback({
        status: "success",
        format,
        fileName,
        message: `Downloaded ${fileName}.`,
      });
    } catch {
      setExportFeedback({
        status: "error",
        format,
        message: "Export failed. Check your connection and try again.",
      });
    }
  };

  if (!profileReady) {
    return (
      <EmptyState
        icon={Sparkles}
        title="Verify your profile first"
        description="Generation only uses verified facts. Add and verify your career profile, then come back."
        action={
          <Button asChild>
            <a href="/profile">Open profile</a>
          </Button>
        }
      />
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="min-w-0 space-y-4">
        {/* Blocking issues above the fold */}
        {report && !editing ? <GroundingBanner report={report} /> : null}

        <Tabs
          value={activeTab}
          onValueChange={(value) => {
            setActiveTab(value as "cv" | "cover_letter");
            cancelEditing();
            setSelectedClaim(null);
            setExportFeedback({ status: "idle" });
          }}
        >
          <TabsList>
            <TabsTrigger value="cv">
              <FileText className="size-4" aria-hidden="true" /> Resume
            </TabsTrigger>
            <TabsTrigger value="cover_letter">
              <Mail className="size-4" aria-hidden="true" /> Cover letter
            </TabsTrigger>
          </TabsList>

          {(["cv", "cover_letter"] as const).map((kind) => {
            const kindArtifact = kind === "cv" ? cvArtifact : letterArtifact;
            const kindState = kind === "cv" ? cvState : letterState;
            const kindPending = kind === "cv" ? cvPending : letterPending;
            const kindAction = kind === "cv" ? cvAction : letterAction;

            return (
              <TabsContent key={kind} value={kind}>
                {!kindArtifact ? (
                  <Card>
                    <CardHeader>
                      <CardTitle>
                        {kind === "cv" ? "Tailored resume" : "Cover letter"}
                      </CardTitle>
                      <CardDescription>
                        Generated only from your verified facts and this job.
                        Nothing is invented — you edit every line.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {kindState.message ? (
                        <Alert
                          tone={
                            kindState.status === "success"
                              ? "success"
                              : "danger"
                          }
                        >
                          {kindState.message}
                        </Alert>
                      ) : null}
                      <form action={kindAction}>
                        <input
                          type="hidden"
                          name="applicationId"
                          value={applicationId}
                        />
                        <input type="hidden" name="kind" value={kind} />
                        <Button
                          type="submit"
                          loading={kindPending}
                          disabled={!profileReady}
                        >
                          <Sparkles aria-hidden="true" />
                          {kindPending
                            ? "Generating… (up to 90s)"
                            : `Generate ${kind === "cv" ? "resume" : "cover letter"}`}
                        </Button>
                      </form>
                      <p className="text-muted text-xs">
                        {kindPending
                          ? "If this takes too long it stops automatically and nothing is saved."
                          : "If generation fails, nothing is saved — you can retry or write it manually."}
                      </p>
                    </CardContent>
                  </Card>
                ) : (
                  <Card>
                    <CardHeader>
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <CardTitle>
                            {kind === "cv" ? "Tailored resume" : "Cover letter"}
                          </CardTitle>
                          <CardDescription>
                            Revision {kindArtifact.revision} ·{" "}
                            {kindArtifact.groundingReport.canExport
                              ? "ready to export"
                              : "export blocked"}
                          </CardDescription>
                        </div>
                        <div className="flex gap-2">
                          {editing ? (
                            <>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={cancelEditing}
                              >
                                Cancel
                              </Button>
                              <Button
                                size="sm"
                                onClick={submitEdit}
                                loading={editPending}
                              >
                                <Save aria-hidden="true" /> Save
                              </Button>
                            </>
                          ) : (
                            <>
                              <Button
                                variant="secondary"
                                size="sm"
                                onClick={startEditing}
                              >
                                <Pencil aria-hidden="true" /> Edit
                              </Button>
                              <form action={kindAction}>
                                <input
                                  type="hidden"
                                  name="applicationId"
                                  value={applicationId}
                                />
                                <input type="hidden" name="kind" value={kind} />
                                <Button
                                  type="submit"
                                  variant="secondary"
                                  size="sm"
                                  loading={kindPending}
                                >
                                  <RefreshCw aria-hidden="true" />
                                  {kindPending ? "Regenerating…" : "Regenerate"}
                                </Button>
                              </form>
                            </>
                          )}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      {editState.message ? (
                        <Alert
                          tone={
                            editState.status === "success"
                              ? "success"
                              : "danger"
                          }
                        >
                          {editState.message}
                        </Alert>
                      ) : null}
                      {generateState.message && !editing ? (
                        <Alert
                          tone={
                            generateState.status === "success"
                              ? "success"
                              : "danger"
                          }
                        >
                          {generateState.message}
                        </Alert>
                      ) : null}

                      {content ? (
                        <>
                          <DocumentView
                            content={content}
                            facts={facts}
                            report={report}
                            editing={editing}
                            onChange={(next) => setDraft(next)}
                            onShowEvidence={(claim) =>
                              setSelectedClaim(
                                selectedClaim === claim ? null : claim,
                              )
                            }
                          />
                          {editing ? (
                            <form
                              ref={documentForm}
                              action={editAction}
                              className="hidden"
                            >
                              <input
                                type="hidden"
                                name="applicationId"
                                value={applicationId}
                              />
                              <input type="hidden" name="kind" value={kind} />
                              <input
                                type="hidden"
                                name="baseRevision"
                                value={baseRevision}
                              />
                              <input
                                type="hidden"
                                name="content"
                                value={JSON.stringify(content)}
                              />
                            </form>
                          ) : null}
                        </>
                      ) : null}
                    </CardContent>
                  </Card>
                )}
              </TabsContent>
            );
          })}
        </Tabs>
      </div>

      {/* Right rail: job + evidence */}
      <aside className="space-y-4">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Target job</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <p className="text-ink-950 text-sm font-medium">{job.title}</p>
            {job.company ? (
              <p className="text-muted text-xs">{job.company}</p>
            ) : null}
            <details className="text-muted text-xs">
              <summary className="cursor-pointer">Job description</summary>
              <p className="mt-2 leading-relaxed whitespace-pre-wrap">
                {job.description.slice(0, 1200)}
                {job.description.length > 1200 ? "…" : ""}
              </p>
            </details>
          </CardContent>
        </Card>

        {selectedClaim ? (
          <EvidenceViewer
            claim={selectedClaim}
            facts={facts}
            onClose={() => setSelectedClaim(null)}
          />
        ) : (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Verified evidence</CardTitle>
              <CardDescription className="text-xs">
                Click any claim in the document to see the facts behind it.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-2">
                {facts.slice(0, 8).map((fact) => (
                  <li key={fact.id} className="flex items-start gap-2">
                    <CheckCircle2
                      className="text-success-700 mt-0.5 size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="text-ink-900 truncate text-xs font-medium">
                        {fact.title}
                      </p>
                      {fact.organization ? (
                        <p className="text-muted truncate text-xs">
                          {fact.organization}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
              {facts.length > 8 ? (
                <p className="text-muted mt-2 text-xs">
                  + {facts.length - 8} more in your profile
                </p>
              ) : null}
            </CardContent>
          </Card>
        )}

        {/* Version history */}
        {history[activeTab].length > 1 ? (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm">Version history</CardTitle>
              <CardDescription className="text-xs">
                Every save and regeneration is kept.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ul className="space-y-1.5">
                {history[activeTab].map((entry) => (
                  <li
                    key={entry.revision}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="text-ink-900 font-medium">
                      Revision {entry.revision}
                      {artifact?.revision === entry.revision ? (
                        <span className="text-muted font-normal">
                          {" "}
                          · current
                        </span>
                      ) : null}
                    </span>
                    <span
                      className={
                        entry.canExport ? "text-success-700" : "text-danger-700"
                      }
                    >
                      {entry.canExport ? "verified" : "blocked"}
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        ) : null}

        {/* Export gate */}
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-sm">Export</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {!artifact ? (
              <p className="text-muted text-xs">
                Generate a document to enable export.
              </p>
            ) : report?.canExport ? (
              <>
                <p className="text-muted text-xs">
                  Classic ATS template, rendered from this verified revision.
                  DOCX and PDF are single-column with no tables or images.
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => runExport("docx")}
                    disabled={exportBusy}
                    loading={exportBusy && exportFeedback.format === "docx"}
                  >
                    <Download aria-hidden="true" /> DOCX
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => runExport("pdf")}
                    disabled={exportBusy}
                    loading={exportBusy && exportFeedback.format === "pdf"}
                  >
                    <Download aria-hidden="true" /> PDF
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => runExport("text")}
                    disabled={exportBusy}
                    loading={exportBusy && exportFeedback.format === "text"}
                  >
                    <Copy aria-hidden="true" /> Copy text
                  </Button>
                </div>
                {exportFeedback.status === "success" ? (
                  <Alert tone="success">
                    <p>{exportFeedback.message}</p>
                    {exportFeedback.url ? (
                      <p className="mt-1">
                        <a
                          href={exportFeedback.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium underline underline-offset-2"
                        >
                          Open download
                          {exportFeedback.fileName
                            ? `: ${exportFeedback.fileName}`
                            : ""}
                        </a>
                      </p>
                    ) : null}
                  </Alert>
                ) : null}
                {exportFeedback.status === "error" ? (
                  <Alert tone="danger">{exportFeedback.message}</Alert>
                ) : null}
              </>
            ) : (
              <>
                <Alert tone="danger" title="Export blocked">
                  Fix the {report?.blockingCount} unverified claim
                  {report?.blockingCount === 1 ? "" : "s"} listed above. Each
                  one needs a verified fact cited, or removal.
                </Alert>
                <Button size="sm" disabled>
                  Export disabled
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </aside>
    </div>
  );
}
