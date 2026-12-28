import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { PageHeader } from "@/components/app/page-header";
import { getArtifact, listArtifactHistory } from "@/lib/repositories/artifacts";
import { getApplication } from "@/lib/repositories/applications";
import { listApplicationTimeline } from "@/lib/repositories/audit";
import { getFitAnalysisForJob } from "@/lib/repositories/fit";
import { safeExternalUrl } from "@/lib/security/url";
import { requireSession } from "@/lib/session";

import { ApplicationTracker } from "./tracker";
import { GenerationWorkspace } from "./workspace";

// Reads the session and the application on every request.
export const instant = false;

export const metadata: Metadata = {
  title: "Generation workspace",
  description:
    "Edit your tailored CV and cover letter, with every claim tied to a verified fact.",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ApplicationWorkspacePage({
  params,
}: {
  params: Promise<{ applicationId: string }>;
}) {
  const { applicationId } = await params;

  if (!UUID.test(applicationId)) notFound();

  const { user } = await requireSession();

  // Authorization first: someone else's application is a 404.
  const application = await getApplication(user.id, applicationId);
  if (!application) notFound();

  const [fit, cvArtifact, letterArtifact, cvHistory, letterHistory, timeline] =
    await Promise.all([
      getFitAnalysisForJob(user.id, application.jobId),
      getArtifact(applicationId, "cv"),
      getArtifact(applicationId, "cover_letter"),
      listArtifactHistory(applicationId, "cv"),
      listArtifactHistory(applicationId, "cover_letter"),
      listApplicationTimeline(user.id, applicationId),
    ]);

  if (fit.state === "not-found") notFound();

  const profileReady = fit.state === "ready";

  return (
    <>
      <PageHeader
        eyebrow="Prepare"
        title="Generation workspace"
        description="Your tailored documents. Every claim cites a verified fact — click any claim to see its evidence."
        actions={
          <span className="text-muted text-sm">
            {profileReady
              ? `Profile revision ${fit.profileRevision} · ${fit.facts.length} verified facts`
              : "Profile not verified yet"}
          </span>
        }
      />

      <div className="mb-6">
        <ApplicationTracker
          application={{
            id: application.id,
            status: application.status,
            appliedAt: application.appliedAt?.toISOString() ?? null,
            createdAt: application.createdAt.toISOString(),
            updatedAt: application.updatedAt.toISOString(),
            notes: application.notes,
          }}
          job={{
            title: fit.job.title,
            company: fit.job.company,
            location: fit.job.location,
            sourceUrl: safeExternalUrl(fit.job.sourceUrl),
          }}
          artifacts={[
            ...(cvArtifact
              ? [
                  {
                    kind: "cv" as const,
                    revision: cvArtifact.revision,
                    canExport: cvArtifact.groundingReport.canExport,
                    updatedAt: cvArtifact.updatedAt.toISOString(),
                  },
                ]
              : []),
            ...(letterArtifact
              ? [
                  {
                    kind: "cover_letter" as const,
                    revision: letterArtifact.revision,
                    canExport: letterArtifact.groundingReport.canExport,
                    updatedAt: letterArtifact.updatedAt.toISOString(),
                  },
                ]
              : []),
          ]}
          timeline={timeline.map((event) => ({
            id: event.id,
            action: event.action,
            createdAt: event.createdAt.toISOString(),
            metadata:
              (event.metadata as Record<string, unknown> | null) ?? null,
          }))}
        />
      </div>

      <GenerationWorkspace
        applicationId={applicationId}
        applicationStatus={application.status}
        job={{
          id: fit.job.id,
          title: fit.job.title,
          company: fit.job.company,
          location: fit.job.location,
          description: fit.job.descriptionText ?? "",
        }}
        profileReady={profileReady}
        facts={
          fit.state === "ready"
            ? fit.facts.map((fact) => ({
                id: fact.id,
                kind: fact.kind,
                title: fact.title,
                organization: fact.organization,
                startDate: fact.startDate,
                endDate: fact.endDate,
                isCurrent: fact.isCurrent,
                location: fact.location,
                description: fact.description,
                bullets: fact.bullets,
                skills: fact.skills,
                sourceQuote: fact.sourceQuote,
              }))
            : []
        }
        cvArtifact={
          cvArtifact
            ? {
                id: cvArtifact.id,
                content: cvArtifact.content,
                groundingReport: cvArtifact.groundingReport,
                revision: cvArtifact.revision,
              }
            : null
        }
        letterArtifact={
          letterArtifact
            ? {
                id: letterArtifact.id,
                content: letterArtifact.content,
                groundingReport: letterArtifact.groundingReport,
                revision: letterArtifact.revision,
              }
            : null
        }
        history={{
          cv: cvHistory.map((a) => ({
            revision: a.revision,
            createdAt: a.createdAt.toISOString(),
            canExport: a.groundingReport.canExport,
          })),
          cover_letter: letterHistory.map((a) => ({
            revision: a.revision,
            createdAt: a.createdAt.toISOString(),
            canExport: a.groundingReport.canExport,
          })),
        }}
      />
    </>
  );
}
