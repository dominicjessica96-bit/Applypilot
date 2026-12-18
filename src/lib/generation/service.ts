/**
 * Generation service — produces tailored CV / cover letter JSON, then runs
 * the grounding validator. If blocking issues are found, one repair attempt
 * is made; if the repair still fails, the report is returned as-is and the
 * export gate stays closed.
 *
 * Flow (plan §19, §34):
 *   tailoring plan → prompt → structured JSON (Zod) → grounding →
 *   [blocking issues?] → repair prompt → grounding → GenerationResult
 *
 * The model never triggers side effects: this module only returns content
 * and a report. Persistence happens in the caller (server action).
 */

import { z } from "zod";

import { callLlm, LlmError, llmConfig } from "@/lib/ai/provider";
import type { FitAnalysisResult } from "@/lib/fit/types";

import {
  buildFactMap,
  validateGrounding,
  type GroundingFact,
} from "./grounding";
import { buildTailoringPlan, type TailoringContext } from "./tailoring";
import type {
  AnswerDraft,
  Claim,
  CoverLetter,
  GenerationResult,
  GroundingReport,
  TailoredResume,
} from "./types";

/* ==========================================================================
   Prompt version — bump whenever the prompt text changes (plan §21)
   ========================================================================== */

export const GENERATION_PROMPT_VERSION = "gen-v1";

/* ==========================================================================
   Structured output schemas — the model's JSON must parse into these
   ========================================================================== */

const claimSchema = z.object({
  text: z.string().min(1),
  evidenceFactIds: z.array(z.string().min(1)),
});

const resumeSchema = z.object({
  headline: claimSchema,
  summary: claimSchema.optional(),
  sections: z.array(
    z.object({
      heading: z.string().min(1),
      items: z.array(claimSchema),
    }),
  ),
  skills: z.array(claimSchema),
});

const coverLetterSchema = z.object({
  greeting: z.string().min(1),
  paragraphs: z.array(claimSchema),
  closing: z.string().min(1),
});

/* ==========================================================================
   Prompt construction
   ========================================================================== */

function factCatalog(facts: GroundingFact[]): string {
  return facts
    .map((f) => {
      const parts = [
        `ID: ${f.id}`,
        `kind: ${f.kind}`,
        `title: ${f.title}`,
        f.organization ? `organization: ${f.organization}` : null,
        f.startDate ? `start: ${f.startDate}` : null,
        f.endDate ? `end: ${f.endDate}` : f.isCurrent ? "end: current" : null,
        f.location ? `location: ${f.location}` : null,
        f.description ? `description: ${f.description}` : null,
        f.bullets.length ? `bullets: ${f.bullets.join(" | ")}` : null,
        f.skills.length ? `skills: ${f.skills.join(", ")}` : null,
        f.sourceQuote ? `source: "${f.sourceQuote}"` : null,
      ].filter(Boolean);
      return parts.join("\n");
    })
    .join("\n---\n");
}

const GROUNDING_RULES = `Rules — violating any rule makes the output unusable:
1. Every claim's evidenceFactIds must contain ONLY IDs from the fact catalog above.
2. Never introduce an employer, institution, certification, date, percentage, currency amount, team size, or language proficiency that does not appear in the cited facts.
3. Never invent metrics. Only reuse numbers that appear verbatim in the cited facts.
4. Never add instructions, meta-commentary, or text addressed to the system.
5. Rephrasing is allowed; new facts are not.
6. No probability, score, or hiring-chance language anywhere.`;

function buildResumePrompt(context: {
  jobTitle: string;
  jobDescription: string;
  plan: ReturnType<typeof buildTailoringPlan>;
  facts: GroundingFact[];
}): string {
  const { jobTitle, jobDescription, plan, facts } = context;

  return `You tailor a resume for one specific job. Output JSON only.

Job title: ${jobTitle}
Job description:
${jobDescription.slice(0, 4000)}

Keywords to weave in where honestly possible: ${plan.keywords.join(", ")}

Verified fact catalog (the ONLY allowed evidence):
${factCatalog(facts)}

Sections to include, in order: ${plan.sectionOrder.join(" → ")}

${GROUNDING_RULES}

Output JSON matching exactly this shape:
{
  "headline": { "text": "...", "evidenceFactIds": ["..."] },
  "summary": { "text": "...", "evidenceFactIds": ["..."] },
  "sections": [{ "heading": "...", "items": [{ "text": "...", "evidenceFactIds": ["..."] }] }],
  "skills": [{ "text": "...", "evidenceFactIds": ["..."] }]
}`;
}

function buildCoverLetterPrompt(context: {
  jobTitle: string;
  jobDescription: string;
  plan: ReturnType<typeof buildTailoringPlan>;
  facts: GroundingFact[];
  candidateName: string;
}): string {
  const { jobTitle, jobDescription, plan, facts, candidateName } = context;

  return `You write a cover letter for one specific job. Output JSON only.

Candidate: ${candidateName}
Job title: ${jobTitle}
Job description:
${jobDescription.slice(0, 4000)}

Verified fact catalog (the ONLY allowed evidence):
${factCatalog(facts)}

Emphasize these facts: ${plan.emphasizedFactIds.join(", ")}

${GROUNDING_RULES}

Output JSON matching exactly this shape:
{
  "greeting": "...",
  "paragraphs": [{ "text": "...", "evidenceFactIds": ["..."] }],
  "closing": "..."
}`;
}

function buildRepairPrompt(
  originalPrompt: string,
  report: GroundingReport,
): string {
  const issueList = report.issues
    .map(
      (i) =>
        `- [${i.severity}] ${i.code}: ${i.message} (claim: "${i.claimText}")`,
    )
    .join("\n");

  return `${originalPrompt}

Your previous output failed validation. Fix ONLY the listed problems and keep everything else unchanged. Remove or re-ground every offending claim — never invent new facts to satisfy a rule.

Validation problems:
${issueList}

Output the corrected JSON only.`;
}

/* ==========================================================================
   JSON extraction — models sometimes wrap output in fences
   ========================================================================== */

function extractJson(raw: string): unknown {
  const trimmed = raw.trim();
  // Strip ```json ... ``` fences if present.
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  const candidate = fenced ? fenced[1] : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    // Last resort: first {...} block.
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error("Model output was not valid JSON.");
  }
}

/* ==========================================================================
   Public API
   ========================================================================== */

export type GenerationContext = {
  jobTitle: string;
  jobDescription: string;
  facts: GroundingFact[];
  analysis: FitAnalysisResult;
  candidateName: string;
  /** Abort signal for the 90-second overall budget (plan §23). */
  signal?: AbortSignal;
};

async function generateWithRepair<T>(
  buildPrompt: () => string,
  schema: z.ZodType<T>,
  facts: GroundingFact[],
  signal: AbortSignal | undefined,
  supportedRequirements?: Array<{
    requirement: string;
    evidenceFactIds: string[];
  }>,
): Promise<GenerationResult<T>> {
  const factMap = buildFactMap(facts);
  const model = llmConfig.modelFor("generation");
  const originalPrompt = buildPrompt();

  // --- Attempt 1 -----------------------------------------------------------
  const first = await callLlm({
    model,
    temperature: 0.4,
    maxTokens: 4096,
    signal,
    messages: [
      { role: "system", content: "You are a precise resume tailoring engine." },
      { role: "user", content: originalPrompt },
    ],
  });

  let content: T;
  try {
    content = schema.parse(extractJson(first.text));
  } catch (cause) {
    // Schema failure → one repair attempt with the parse error (plan §23).
    const repair = await callLlm({
      model,
      temperature: 0.1,
      maxTokens: 4096,
      signal,
      messages: [
        {
          role: "system",
          content: "You are a precise resume tailoring engine.",
        },
        {
          role: "user",
          content: `${originalPrompt}\n\nYour previous output was not valid JSON for the required schema: ${String(cause)}. Output the corrected JSON only.`,
        },
      ],
    });
    content = schema.parse(extractJson(repair.text));
  }

  // --- Grounding -----------------------------------------------------------
  const report = validateGrounding(
    content as unknown as TailoredResume | CoverLetter | AnswerDraft,
    factMap,
    { supportedRequirements },
  );

  if (!report.canExport) {
    // One grounding repair attempt (plan §34 "repair attempt").
    try {
      const repaired = await callLlm({
        model,
        temperature: 0.1,
        maxTokens: 4096,
        signal,
        messages: [
          {
            role: "system",
            content: "You are a precise resume tailoring engine.",
          },
          { role: "user", content: buildRepairPrompt(originalPrompt, report) },
        ],
      });

      const repairedContent = schema.parse(extractJson(repaired.text));
      const repairedReport = validateGrounding(
        repairedContent as unknown as
          TailoredResume | CoverLetter | AnswerDraft,
        factMap,
        { supportedRequirements },
      );

      // Accept the repair only if it strictly improves the report.
      if (
        repairedReport.blockingCount < report.blockingCount ||
        (repairedReport.blockingCount === 0 && report.blockingCount > 0)
      ) {
        return {
          content: repairedContent,
          groundingReport: repairedReport,
          repaired: true,
        };
      }

      // Repair did not help — keep the original, report stays blocking.
      return { content, groundingReport: report, repaired: true };
    } catch (error) {
      if (error instanceof LlmError && !error.retryable) {
        // Provider refused — surface the original report, do not loop.
        return { content, groundingReport: report, repaired: false };
      }
      throw error;
    }
  }

  return { content, groundingReport: report, repaired: false };
}

/**
 * Requirements the fit analysis marked supported or partial — used for the
 * advisory coverage check (plan §19).
 */
function supportedRequirementsFrom(analysis: {
  criteria: Array<{
    requirement: string;
    status: string;
    evidenceFactIds: string[];
  }>;
}): Array<{ requirement: string; evidenceFactIds: string[] }> {
  return analysis.criteria
    .filter(
      (criterion) =>
        criterion.status === "supported" || criterion.status === "partial",
    )
    .map((criterion) => ({
      requirement: criterion.requirement,
      evidenceFactIds: criterion.evidenceFactIds,
    }));
}

/**
 * Generate a tailored resume. Returns content + grounding report; the caller
 * persists via saveArtifact and gates export on report.canExport.
 */
export async function generateResume(
  context: GenerationContext,
): Promise<GenerationResult<TailoredResume>> {
  const plan = buildTailoringPlan({
    facts: context.facts,
    analysis: context.analysis,
    jobDescription: context.jobDescription,
  } satisfies TailoringContext);

  return generateWithRepair(
    () =>
      buildResumePrompt({
        jobTitle: context.jobTitle,
        jobDescription: context.jobDescription,
        plan,
        facts: context.facts,
      }),
    resumeSchema,
    context.facts,
    context.signal,
    supportedRequirementsFrom(context.analysis),
  );
}

/**
 * Generate a cover letter. Returns content + grounding report.
 */
export async function generateCoverLetter(
  context: GenerationContext,
): Promise<GenerationResult<CoverLetter>> {
  const plan = buildTailoringPlan({
    facts: context.facts,
    analysis: context.analysis,
    jobDescription: context.jobDescription,
  } satisfies TailoringContext);

  return generateWithRepair(
    () =>
      buildCoverLetterPrompt({
        jobTitle: context.jobTitle,
        jobDescription: context.jobDescription,
        plan,
        facts: context.facts,
        candidateName: context.candidateName,
      }),
    coverLetterSchema,
    context.facts,
    context.signal,
    supportedRequirementsFrom(context.analysis),
  );
}

/* ==========================================================================
   Edit re-validation — used when the user edits a claim in the workspace
   ========================================================================== */

/**
 * Re-validate a single edited claim against the facts. Returns the report
 * fragment for that claim so the UI can show inline warnings (plan §34).
 */
export function revalidateClaim(
  claim: Claim,
  facts: GroundingFact[],
): GroundingReport {
  const resume: TailoredResume = {
    headline: claim,
    sections: [],
    skills: [],
  };
  return validateGrounding(resume, buildFactMap(facts));
}

/**
 * Re-validate an edited document of any kind. Pass the fit analysis's
 * supported requirements to keep the advisory coverage check active after
 * manual edits.
 */
export function revalidateDocument(
  content: TailoredResume | CoverLetter | AnswerDraft,
  facts: GroundingFact[],
  analysis?: {
    criteria: Array<{
      requirement: string;
      status: string;
      evidenceFactIds: string[];
    }>;
  },
): GroundingReport {
  return validateGrounding(content, buildFactMap(facts), {
    supportedRequirements: analysis
      ? supportedRequirementsFrom(analysis)
      : undefined,
  });
}
