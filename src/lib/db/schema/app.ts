import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { FitCriterion, FitSummary } from "@/lib/fit/types";
import type {
  ArtifactKind,
  ArtifactFormat,
  TailoredResume,
  CoverLetter,
  AnswerDraft,
  GroundingReport,
} from "@/lib/generation/types";

import { user } from "./auth";

/* ==========================================================================
   ApplyPilot product tables
   Every row that belongs to a person carries `user_id` and is only ever
   queried with the session user's id. See src/lib/repositories.
   ========================================================================== */

export const profiles = pgTable("profiles", {
  id: text("id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  fullName: text("full_name"),
  headline: text("headline"),
  location: text("location"),
  phone: text("phone"),
  links: jsonb("links").$type<Record<string, string>>().default({}).notNull(),
  consentedAt: timestamp("consented_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
});

export const careerProfiles = pgTable(
  "career_profiles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    currentRevision: integer("current_revision").default(0).notNull(),
    status: text("status")
      .$type<"draft" | "verified">()
      .default("draft")
      .notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [uniqueIndex("career_profiles_user_id_idx").on(table.userId)],
);

export const profileSnapshots = pgTable(
  "profile_snapshots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    careerProfileId: uuid("career_profile_id")
      .notNull()
      .references(() => careerProfiles.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    snapshot: jsonb("snapshot").$type<Record<string, unknown>>().notNull(),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("profile_snapshots_revision_idx").on(
      table.careerProfileId,
      table.revision,
    ),
  ],
);

export const profileFacts = pgTable(
  "profile_facts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    careerProfileId: uuid("career_profile_id")
      .notNull()
      .references(() => careerProfiles.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    title: text("title").notNull(),
    organization: text("organization"),
    startDate: text("start_date"),
    endDate: text("end_date"),
    isCurrent: boolean("is_current").default(false).notNull(),
    location: text("location"),
    description: text("description"),
    bullets: text("bullets")
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    skills: text("skills")
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    sourceQuote: text("source_quote"),
    sourcePage: integer("source_page"),
    confidence: real("confidence"),
    verified: boolean("verified").default(false).notNull(),
    /** Document order from the source CV, so review matches reading order. */
    position: integer("position").default(0).notNull(),
    version: integer("version").default(1).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("profile_facts_career_profile_id_idx").on(
      table.careerProfileId,
      table.kind,
    ),
  ],
);

export const cvFiles = pgTable(
  "cv_files",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    storagePath: text("storage_path").notNull(),
    originalName: text("original_name"),
    mime: text("mime"),
    sizeBytes: integer("size_bytes"),
    sha256: text("sha256"),
    pageCount: integer("page_count"),
    parseStatus: text("parse_status")
      .$type<"pending" | "processing" | "parsed" | "failed">()
      .default("pending")
      .notNull(),
    parseError: text("parse_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (table) => [index("cv_files_user_id_idx").on(table.userId)],
);

export const jobPreferences = pgTable("job_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  titles: text("titles")
    .array()
    .default(sql`'{}'::text[]`)
    .notNull(),
  locations: text("locations")
    .array()
    .default(sql`'{}'::text[]`)
    .notNull(),
  workModes: text("work_modes")
    .array()
    .default(sql`'{}'::text[]`)
    .notNull(),
  minYears: integer("min_years"),
  maxYears: integer("max_years"),
  authorization: text("authorization"),
  excludedCompanies: text("excluded_companies")
    .array()
    .default(sql`'{}'::text[]`)
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const jobSources = pgTable(
  "job_sources",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    type: text("type").$type<"manual" | "api">().default("manual").notNull(),
    termsUrl: text("terms_url"),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [uniqueIndex("job_sources_name_idx").on(table.name)],
);

export const jobs = pgTable(
  "jobs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sourceId: uuid("source_id").references(() => jobSources.id, {
      onDelete: "set null",
    }),
    sourceUrl: text("source_url").notNull(),
    title: text("title").notNull(),
    company: text("company").notNull(),
    location: text("location"),
    workMode: text("work_mode"),
    employmentType: text("employment_type"),
    seniority: text("seniority"),
    descriptionText: text("description_text"),
    requirements: jsonb("requirements").$type<unknown>(),
    postedAt: timestamp("posted_at", { withTimezone: true }),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    status: text("status")
      .$type<"active" | "expired" | "removed">()
      .default("active")
      .notNull(),
    contentHash: text("content_hash"),
    dedupeKey: text("dedupe_key").notNull().unique(),
    /**
     * Set only for a job a person pasted themselves. Those rows are visible to
     * their owner and never enter the shared catalog.
     */
    createdByUserId: text("created_by_user_id").references(() => user.id, {
      onDelete: "cascade",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("jobs_status_expires_at_idx").on(table.status, table.expiresAt),
    index("jobs_created_by_user_id_idx").on(table.createdByUserId),
  ],
);

export const matchAnalyses = pgTable(
  "match_analyses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "cascade" }),
    profileRevision: integer("profile_revision").notNull(),
    jobContentHash: text("job_content_hash").notNull(),
    analyzerVersion: text("analyzer_version").notNull(),
    /** Exact input digest, including preferences that affect gates. */
    inputHash: text("input_hash").notNull(),
    criteria: jsonb("criteria").$type<FitCriterion[]>().notNull(),
    summary: jsonb("summary").$type<FitSummary>().notNull(),
    computedAt: timestamp("computed_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    uniqueIndex("match_analyses_cache_key_idx").on(
      table.userId,
      table.jobId,
      table.profileRevision,
      table.jobContentHash,
      table.analyzerVersion,
    ),
    index("match_analyses_user_id_idx").on(table.userId),
    index("match_analyses_job_id_idx").on(table.jobId),
  ],
);

export const applications = pgTable(
  "applications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    jobId: uuid("job_id")
      .notNull()
      .references(() => jobs.id, { onDelete: "restrict" }),
    status: text("status")
      .$type<
        | "saved"
        | "preparing"
        | "ready"
        | "applied"
        | "interview"
        | "offer"
        | "rejected"
        | "withdrawn"
      >()
      .default("saved")
      .notNull(),
    appliedAt: timestamp("applied_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("applications_user_job_idx").on(table.userId, table.jobId),
    index("applications_user_status_idx").on(
      table.userId,
      table.status,
      table.updatedAt,
    ),
  ],
);

export const applicationArtifacts = pgTable(
  "application_artifacts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id, { onDelete: "cascade" }),
    kind: text("kind").$type<ArtifactKind>().notNull(),
    format: text("format").$type<ArtifactFormat>().notNull(),
    /** Canonical JSON content — the source of truth for rendering. */
    content: jsonb("content")
      .$type<TailoredResume | CoverLetter | AnswerDraft>()
      .notNull(),
    /** Grounding report computed at generation time, re-validated on save. */
    groundingReport: jsonb("grounding_report")
      .$type<GroundingReport>()
      .notNull(),
    /** Revision number — increments on each regeneration or edit. */
    revision: integer("revision").default(1).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("application_artifacts_application_id_idx").on(table.applicationId),
    index("application_artifacts_app_kind_idx").on(
      table.applicationId,
      table.kind,
    ),
  ],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    action: text("action").notNull(),
    recordType: text("record_type"),
    recordId: text("record_id"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    requestId: text("request_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index("audit_events_user_id_created_at_idx").on(
      table.userId,
      table.createdAt,
    ),
    index("audit_events_created_at_idx").on(table.createdAt),
  ],
);

export type Profile = typeof profiles.$inferSelect;
export type CareerProfile = typeof careerProfiles.$inferSelect;
export type ProfileSnapshot = typeof profileSnapshots.$inferSelect;
export type ProfileFact = typeof profileFacts.$inferSelect;
export type CvFile = typeof cvFiles.$inferSelect;
export type JobPreferences = typeof jobPreferences.$inferSelect;
export type JobSource = typeof jobSources.$inferSelect;
export type Job = typeof jobs.$inferSelect;
export type JobStatus = Job["status"];
export type MatchAnalysis = typeof matchAnalyses.$inferSelect;
export type Application = typeof applications.$inferSelect;
export type ApplicationArtifact = typeof applicationArtifacts.$inferSelect;
export type AuditEvent = typeof auditEvents.$inferSelect;
export type ApplicationStatus = Application["status"];
