# ApplyPilot

ApplyPilot is an AI-assisted job discovery and application platform for Nigerian job seekers. It helps candidates find relevant vacancies, check how well they fit, prepare tailored CVs and cover letters from **verified** career facts, and track applications — while keeping the candidate in control of every submission.

This repository is the Foundry MVP: a responsive web app with a limited, sourced job catalog and a **manual** apply handoff. Broad ATS autofill and automated submissions are out of scope for this release.

## Who it is for

Actively applying Nigerian graduates and professionals who already have a CV, know the kinds of roles they want, and need a faster, more accurate way to prepare applications. Recruiters and employer tools are not part of the initial product.

## What the product does

1. **Account and consent** — Sign in with a private workspace and clear CV processing controls.
2. **Verified career profile** — Upload a PDF/DOCX CV, extract structured facts, then review and confirm them.
3. **Preferences** — Set target titles, location, work mode, and eligibility.
4. **Job feed** — Browse sourced vacancies filtered by those preferences, save the ones worth pursuing, or paste a job found elsewhere. Every imported card links back to its source.
5. **Fit review** — See supported requirements, partial matches, missing evidence, and hard blockers. Scores (if shown) measure alignment, not hiring probability.
6. **Application workspace** — Generate an editable CV and cover letter grounded only in verified facts; optionally draft screening answers.
7. **Export and apply** — Download or copy materials, open the official application URL, submit outside ApplyPilot, then mark the job as applied.
8. **Tracking** — Keep saved, preparing, ready, applied, interview, offer, rejected, and withdrawn statuses in one place.

## What it does not do (Foundry)

- Promise bulk or automatic applications
- Scrape sites, automate LinkedIn, bypass CAPTCHA, or fill every ATS
- Guarantee interviews, responses, or job offers
- Include payments, an employer portal, or a native mobile app

AI generation must not invent dates, metrics, employers, skills, or outcomes. The verified career profile is the only source of candidate claims.

### How the career profile is built

The CV upload is a presigned PUT straight to private Blob storage. The server
then reads the object back, so the browser's declared type is never trusted:
magic bytes decide PDF vs DOCX → text extraction (`unpdf` / `mammoth`) →
structured facts → review UI → verification snapshot.

Extraction is currently **deterministic** (section headings, date ranges, bullets,
and skills), so it works without an AI key and returns the same facts for the
same file. The AI extractor will fill the same `DraftFact` shape, so the review
UI, source quotes, and snapshot logic stay unchanged. Scanned or image-only PDFs
are rejected with a clear message and a manual-entry fallback.

## Tech stack

- [Next.js](https://nextjs.org) 16 (App Router, Cache Components) with React 19 and TypeScript
- Tailwind CSS 4 with a custom design-token layer and Radix primitives
- PostgreSQL locally via embedded [PGlite](https://pglite.dev) and [Neon](https://neon.com) free tier in production, with Drizzle ORM and drizzle-kit
- [Better Auth](https://www.better-auth.com) for email/password auth, verification, and password reset
- [Vercel Blob](https://vercel.com/docs/vercel-blob) (private store, presigned uploads) for CV and artifact storage
- [Brevo](https://www.brevo.com) transactional email (Resend supported as an alternative)
- Vercel AI SDK with Anthropic as the primary model provider and OpenAI as fallback (planned)

## Design system

The Phase 1 design system is implemented in [`src/app/globals.css`](./src/app/globals.css) and [`src/components`](./src/components):

- `src/components/ui/` — accessible primitives (buttons, fields, selection controls, dialogs, tabs, tooltips, progress steps, skeletons, empty states).
- `src/components/domain/` — product components (status pills, evidence chips, fit summaries, requirement rows, job cards, application rows).
- `src/app/design/` — a live gallery of tokens, type, spacing, every component state, and the domain patterns.

Run the app and open [http://localhost:3000/design](http://localhost:3000/design). The gallery is available in development. In production it returns a 404 unless `ENABLE_DESIGN_GALLERY=true` is set **at build time**.

The design is light-theme only for the pilot, targets WCAG 2.2 AA, and uses semantic tokens (`bg-surface`, `text-muted`, `border-line`) rather than raw hex values.

## Documentation

- [Product Requirements Document](./docs/PRD.md) — goals, scope, functional requirements, AI safeguards, data model, and delivery plan.
- [Implementation Plan](./docs/IMPLEMENTATION_PLAN.md) — design system, architecture decisions, data model, AI pipeline, phased delivery with exit gates, quality and launch plan.
- [Agent guidelines](./AGENTS.md) — repository conventions and version-matched Next.js docs.
- [Security checklist](./docs/SECURITY_CHECKLIST.md) — Phase 8 controls, evidence, and residual risks.
- [Release checklist](./docs/RELEASE_CHECKLIST.md) — deploy, smoke checks, and human validation tasks.
- [Performance and accessibility report](./docs/PERF_A11Y_REPORT.md) — budgets, automated evidence, and pending manual audits.
- [Incident response runbook](./docs/runbooks/incident-response.md) and [rollback runbook](./docs/runbooks/rollback.md).

## Getting started

Requires Node.js 22 LTS.

```bash
npm install
cp .env.example .env.local     # optional; set BETTER_AUTH_SECRET for stable sessions
npm run db:migrate
npm run dev
```

No database server is required. Local development always uses an embedded
PostgreSQL database (PGlite) stored in `%LOCALAPPDATA%\ApplyPilot\pglite` on
Windows and `.data/pglite` in the project on macOS and Linux. Set `PGLITE_PATH`
to move it. A `DATABASE_URL` in your shell is ignored locally: hosted migrations
use a separate `.env.neon` file and `npm run db:migrate:neon`.

Open [http://localhost:3000](http://localhost:3000) for the landing page, or [http://localhost:3000/design](http://localhost:3000/design) for the design-system gallery.

### Accounts and email

Sign up at `/sign-up`. Without an email key, the verification and password
reset links print in the terminal running `npm run dev` — copy the link into
your browser. With Brevo or Resend configured, the emails are sent normally.

### Job catalog

The feed is seeded from public job APIs: Remotive, Jobicy, Working Nomads, and
Himalayas. Roles open to Nigeria are ranked first; restricted roles stay in the
catalog but appear below them. The full posting text is written to the private
database for fit analysis and is never committed to this repository or rendered
in full. The UI shows a short preview and links to the original posting.

`npm run db:seed:jobs` fetches and upserts the catalog. It is idempotent:
re-running it updates existing rows by company, title, and source URL instead of
duplicating them.

```bash
npm run db:seed:jobs -- --dry-run --limit 12   # preview without writing
npm run db:seed:jobs -- --limit 36             # local embedded database
npm run db:seed:jobs -- --hosted --limit 36    # Neon database from .env.neon
```

To prepare a reviewable CSV from the public APIs, use
`npm run jobs:export-csv`. Pass `--keywords` to search by role phrase (Jobicy's
unified `tag` search and Himalayas' Nigeria-eligible search are used), review
the rows, then import the curated file:

```bash
npm run jobs:export-csv -- --keywords "virtual assistant,customer service" --limit 100 --out data/jobs-va-csr.csv
npm run db:import-jobs -- --file data/jobs-va-csr.csv --dry-run
```

For a curated file instead of the APIs, use `npm run db:import-jobs -- --file
path/to/jobs.csv`. The required columns are `title`, `company`, and
`source_url`; optional columns include `location`, `work_mode`,
`employment_type`, `seniority`, `source_name`, `source_terms_url`, `posted_at`,
`expires_at`, and `description`. Add `--dry-run` to validate the file without
writing, and `--hosted` to target Neon. A bad row is reported with its line
number and skipped as a whole.

A pasted job is private to the person who pasted it: it is stored with
`created_by_user_id`, excluded from the shared catalog, and auto-saved so it is
easy to find. The optional fallback is described in the feed itself, so it needs
no feature flag in this release.

The shared catalog is cached with a `jobs` tag. The nightly expiry cron and an
optional `--revalidate` flag on the seed/import scripts invalidate that tag.
`--revalidate` needs `CRON_SECRET` and a URL: pass
`--url https://your-app.vercel.app`, or set `REVALIDATE_URL`. Vercel does not
expose existing secret values to `vercel env pull`, so if you do not have
`CRON_SECRET` locally, trigger the same route with
`vercel crons run /api/cron/jobs`; Vercel signs the request for you.

### Scripts

```bash
npm run dev          # development server
npm run verify       # lint + typecheck + tests + production build
npm run test         # isolation and repository tests (in-memory database)
npm run typecheck    # generate route types, then run tsc
npm run lint
npm run format
npm run db:generate  # create a migration after changing the schema
npm run db:migrate   # apply migrations to the local embedded database
npm run db:migrate:neon  # apply migrations to the hosted database in .env.neon
npm run db:studio    # inspect data with Drizzle Studio
npm run db:purge     # permanently remove accounts deleted more than 24h ago
npm run db:import-jobs  # import a curation CSV into the catalog
npm run db:seed:jobs    # seed the catalog from public job APIs
npm run jobs:export-csv # search public APIs and write a curation CSV for review
```

`npm run db:purge -- --hosted` runs the same purge against the Neon database
(reads `.env.neon` for the connection and `.env.local` for the Blob token). It
refuses to run when the token is missing, because deleting the rows without the
files would break the retention promise. The production schedule is
`/api/cron/purge`, which Vercel Cron calls daily; it requires `CRON_SECRET` and
refuses to run without it.

`/api/cron/jobs` runs daily to mark postings past their expiry date as
`expired`, then invalidates the catalog cache. It uses the same `CRON_SECRET`.
Vercel Hobby allows two daily cron jobs, and both slots are used: the purge at
03:00 and the expiry sweep at 04:00 (UTC).

### Tests

Tests run against an in-memory PGlite database and never touch local data. Every
repository has a two-user isolation test: user B must not be able to read,
update, or delete user A's rows. Storage tests assert that object keys are
scoped to the owner and that traversal attempts are rejected.

### Authorization model

There is no row-level security. Every query is scoped by `user_id` in the
repository layer, and every protected page and server action calls
`requireSession()`, which reads the session from Better Auth and never accepts a
user id from the client. `src/proxy.ts` only performs optimistic, cookie-only
redirects; it is not an authorization boundary.

## Deployment

The pilot targets Vercel Hobby with a free Neon database.

1. Create a Neon project (region `eu-central-1`) and copy its pooled connection
   string into `.env.neon` (gitignored; see `.env.example`).
2. Create a private Vercel Blob store (Vercel dashboard → Storage → Blob →
   Private, or `vercel blob create-store applypilot-cv --access private --yes`)
   and connect it to the project. This sets `BLOB_READ_WRITE_TOKEN`; run
   `vercel env pull` to get it locally.
3. Create a Brevo account, verify your sender address (Senders, Domains &
   IPs → Senders), create an API key, and set `BREVO_API_KEY` and `EMAIL_FROM`
   to that verified address. Resend works too if you verify a domain.
4. Set `BETTER_AUTH_SECRET` (32+ characters), `BETTER_AUTH_URL`, and
   `NEXT_PUBLIC_APP_URL` to the deployed origin.
5. Import the repository into Vercel, add the same variables (including
   `DATABASE_URL`), and deploy.
6. Run `npm run db:migrate:neon` once from your machine, then seed the catalog
   with `npm run db:seed:jobs -- --hosted`. If you have `CRON_SECRET` locally,
   add `--revalidate --url https://your-app`; otherwise run
   `vercel crons run /api/cron/jobs` after seeding to invalidate the cache. The
   Vercel Cron entries in `vercel.json` call `/api/cron/purge` and
   `/api/cron/jobs` daily. Add a `CRON_SECRET` (16+ random characters) to the
   project so both routes accept Vercel's `Authorization: Bearer` header.

Production refuses to start without `BETTER_AUTH_SECRET`. If Resend or Blob keys
are missing, the app still runs: verification links print to the server log and
file uploads return a clear "storage not configured" error.

CI runs lint, typecheck, tests, and a production build on every push and pull
request (`.github/workflows/ci.yml`). Tests use an in-memory database and need
no services.


