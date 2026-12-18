import "server-only";

import { and, eq } from "drizzle-orm";

import { db } from "@/lib/db";
import { matchAnalyses, type ProfileFact } from "@/lib/db/schema";
import { analyzeFit } from "@/lib/fit/analyze";
import { FIT_ANALYZER_VERSION, type FitAnalysisResult } from "@/lib/fit/types";
import {
  assertValidFitAnalysis,
  validateFitAnalysis,
} from "@/lib/fit/validate";
import { contentHash, sha256 } from "@/lib/jobs/normalize";

import { getCareerProfile, listFacts } from "./career-profiles";
import { getJobForUser, type JobWithSource } from "./jobs";
import { getPreferences } from "./preferences";
import { getProfile } from "./profiles";

export type FitAnalysisReady = {
  state: "ready";
  job: JobWithSource;
  facts: ProfileFact[];
  analysis: FitAnalysisResult;
  profileRevision: number;
  verifiedAt: Date | null;
  computedAt: Date;
  cached: boolean;
};

export type FitAnalysisView =
  | { state: "not-found" }
  | {
      state: "profile-not-ready";
      job: JobWithSource;
      reason: "empty" | "draft";
    }
  | FitAnalysisReady;

export type FitAnalysisOptions = {
  now?: Date;
  /** Recompute even when a cached result matches every input. */
  force?: boolean;
};

/**
 * Returns the deterministic fit analysis for one visible job and the user's
 * verified career profile. Results are cached by user, job, profile revision,
 * job content hash, and analyzer version. The exact input hash also covers
 * profile location and work preferences because those decide gate statuses.
 *
 * Authorization is checked first: someone else's private pasted job returns
 * "not-found" before any profile data is read into a result.
 */
export async function getFitAnalysisForJob(
  userId: string,
  jobId: string,
  options: FitAnalysisOptions = {},
): Promise<FitAnalysisView> {
  const job = await getJobForUser(userId, jobId);

  if (!job) return { state: "not-found" };

  const [careerProfile, facts, preferences, baseProfile] = await Promise.all([
    getCareerProfile(userId),
    listFacts(userId),
    getPreferences(userId),
    getProfile(userId),
  ]);

  const verifiedFacts =
    facts.length > 0 && facts.every((fact) => fact.verified);

  if (
    !careerProfile ||
    careerProfile.status !== "verified" ||
    careerProfile.currentRevision < 1 ||
    !verifiedFacts
  ) {
    return {
      state: "profile-not-ready",
      job,
      reason: facts.length === 0 ? "empty" : "draft",
    };
  }

  const now = options.now ?? new Date();
  const profileRevision = careerProfile.currentRevision;
  const jobContentHash = contentHash(job.descriptionText);
  const profileLocation = baseProfile?.location ?? null;
  const preferredLocations = preferences?.locations ?? [];
  const authorization = preferences?.authorization ?? null;
  const inputHash = sha256(
    JSON.stringify([
      userId,
      jobId,
      profileRevision,
      jobContentHash,
      FIT_ANALYZER_VERSION,
      profileLocation ?? "",
      preferredLocations,
      authorization ?? "",
    ]),
  );

  const cacheWhere = and(
    eq(matchAnalyses.userId, userId),
    eq(matchAnalyses.jobId, jobId),
    eq(matchAnalyses.profileRevision, profileRevision),
    eq(matchAnalyses.jobContentHash, jobContentHash),
    eq(matchAnalyses.analyzerVersion, FIT_ANALYZER_VERSION),
  );

  const [existing] = await db
    .select()
    .from(matchAnalyses)
    .where(cacheWhere)
    .limit(1);

  if (existing && !options.force && existing.inputHash === inputHash) {
    const cachedResult: FitAnalysisResult = {
      criteria: existing.criteria,
      summary: existing.summary,
    };

    if (validateFitAnalysis(cachedResult, facts).length === 0) {
      return {
        state: "ready",
        job,
        facts,
        analysis: cachedResult,
        profileRevision,
        verifiedAt: careerProfile.verifiedAt,
        computedAt: existing.computedAt,
        cached: true,
      };
    }
  }

  const analysis = analyzeFit(job.descriptionText, {
    facts,
    profileLocation,
    preferredLocations,
    authorization,
    now,
  });

  assertValidFitAnalysis(analysis, facts);

  const values = {
    userId,
    jobId,
    profileRevision,
    jobContentHash,
    analyzerVersion: FIT_ANALYZER_VERSION,
    inputHash,
    criteria: analysis.criteria,
    summary: analysis.summary,
    computedAt: now,
  };

  await db
    .insert(matchAnalyses)
    .values(values)
    .onConflictDoUpdate({
      target: [
        matchAnalyses.userId,
        matchAnalyses.jobId,
        matchAnalyses.profileRevision,
        matchAnalyses.jobContentHash,
        matchAnalyses.analyzerVersion,
      ],
      set: {
        inputHash,
        criteria: analysis.criteria,
        summary: analysis.summary,
        computedAt: now,
      },
    });

  return {
    state: "ready",
    job,
    facts,
    analysis,
    profileRevision,
    verifiedAt: careerProfile.verifiedAt,
    computedAt: now,
    cached: false,
  };
}
