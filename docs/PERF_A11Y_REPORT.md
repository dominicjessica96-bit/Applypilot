# Performance and accessibility report (Phase 8)

Measured locally on 28 December 2026 during the Phase 8/9 verification pass
(Windows, Node 22, Next.js 16.4.6, Turbopack production build). Manual browser
measurements that require a deployed URL or a device lab are listed separately
and remain **pending** — no numbers are estimated or fabricated here.

## Automated evidence collected

### Production build

- `npm run build` succeeds (26 routes generated; marketing/privacy/terms/reset
  static, app routes dynamic or partial-prerendered).
- `npm run db:check` — schema and migrations in sync (`0000`–`0005`).
- `npm run verify` — lint (0 errors, 8 pre-existing warnings in
  `jobs/[jobId]/page.tsx` and `fit/types.ts`), typecheck, Vitest (35 files, 293
  tests), and production build all pass.
- `npm run audit:prod` — no unaccepted high/critical findings; six `domutils`
  advisories accepted through the documented allowlist in
  `scripts/audit-prod.mjs` (email-template rendering only).
- `npm run secret:scan` — no high-confidence secrets in tracked files.

### Client JavaScript bundle

From the production build (`.next/static`):

| Measurement | Result | Budget / target |
|---|---|---|
| Total JS files in `.next/static` | 31 files, 1034.8 KiB raw | `size:check` budget 5 MB raw |
| Total gzip of all client chunks | 328.8 KiB | — |
| Largest single chunk | 223.9 KiB raw / ~70 KiB gzip | `size:check` chunk budget 2 MB raw |
| Static shell first-load (`/privacy`, `/terms`) | 175.6 KiB gzip (9 scripts) | Plan §41 app shell target < 180 KiB gzip — **met** |
| Static shell first-load (`/design`, 404) | 171.3 KiB gzip (8 scripts) | met |
| Auth route first-load (`/reset`) | 189.0 KiB gzip (11 scripts) | Plan §41 app shell target < 180 KiB gzip — **over by 9.0 KiB** |

The auth route adds the Better Auth client and form code on top of the shared
shell. Follow-up: either trim shared/auth chunks (for example code-splitting
the auth client) or record an explicit 200 KiB auth-route budget with
rationale. `scripts/check-bundle.mjs` currently guards total raw JS (5 MB) and
largest chunk (2 MB) in CI; it does not yet fail on the gzip first-load number.
The per-page gzip measurement above should be repeated after any change to the
shared layout.

### Database indexes and queries

- `drizzle/0005_safe_mesmero.sql` adds
  `audit_events_created_at_idx` (`audit_events(created_at)`) so the daily
  365-day audit retention sweep does not scan the table.
- Existing indexes cover the main access paths used by the app and metrics
  queries, including `audit_events_user_id_created_at_idx`,
  application/artifact/analysis lookups, job dedupe/source keys, and profile
  ownership lookups (see `src/lib/db/schema/app.ts`).
- No production `EXPLAIN` capture has been run against Neon yet; run it on the
  deployed database once seeded with pilot data and record plans for the job
  feed, match cache lookup, audit list, and admin metrics queries.

## Targets vs. current status

| Metric | Target (plan §41) | Status |
|---|---|---|
| LCP (throttled mobile, 4G) | < 2.5 s | Pending — Lighthouse run on deployed URL |
| INP | < 200 ms | Pending — Lighthouse run on deployed URL |
| CLS | < 0.1 | Pending — Lighthouse run on deployed URL |
| First-load JS (app shell) | < 180 KiB gzipped | Partial — static shell 175.6 KiB gzip; auth route 189.0 KiB gzip |
| Job feed TTFB (cached) | < 500 ms | Pending — measure deployed `/jobs` with Vercel analytics/logs |
| Match p95 | < 20 s | Pending — measure with real provider key in staging |
| Generation p95 | < 60 s | Pending — 90 s client budget and timeout handling tested (`tests/failure-injection.test.ts`); real latency pending |
| Upload → extraction p95 (10 pages) | < 45 s | Pending — deterministic extraction tested on fixtures; timing pending |
| Error rate | < 1% of AI operations | Pending — needs deployed observability; `/api/admin/metrics` aggregates counts |

### How to measure (manual checklist, record results in release evidence)

1. Deploy to a preview/production URL and sign in with a test account containing
   a representative CV and at least one application.
2. Lighthouse in Chrome DevTools (or `npm run audit:lighthouse -- --url <url>`
   when the Lighthouse CLI and Chromium are installed; the wrapper script is
   `scripts/lighthouse-budget.mjs` and fails clearly if the CLI is missing),
   throttled mobile, on `/`, `/sign-in`, `/jobs`, `/jobs/[jobId]`,
   `/applications/[applicationId]`, and `/privacy`. Record LCP, INP, CLS, and
   total byte weight.
3. Check cached `/jobs` TTFB in Vercel logs or with `curl -w "%{time_starttransfer}"`.
4. Capture `EXPLAIN (ANALYZE, BUFFERS)` for the main queries on Neon.
5. Save screenshots/JSON reports with the release notes.

## Accessibility audit

### Implemented in code

- Design tokens and components target WCAG 2.2 AA contrast and visible
  `focus-visible` outlines (`src/app/globals.css`, `src/components/ui/*`).
- Semantic landmarks, labels, `aria-*` descriptions, error/status messaging,
  keyboard-operable Radix primitives, skip link/app shell structure.
- Forms use labelled fields and inline error text; destructive account
  confirmation uses an explicit confirmation control.
- `/admin/metrics` uses a description list for statistics and semantic
  `<time>` for the generated timestamp.

### Pending manual/automated axe audit

The repository now includes a Playwright + `@axe-core/playwright` suite for the
public routes (`tests/playwright/axe-test.ts`, run with `npm run test:e2e` after
`npx playwright install chromium`). It has **not** been run yet in this
environment, and it does not cover signed-in pages, so the Phase 8 exit gate
item **"zero serious axe issues"** is still **not yet evidenced** by an automated
run. Complete this before launch:

1. Run the Playwright axe suite and axe DevTools on every key route,
   unauthenticated and authenticated:
   `/`, `/sign-in`, `/sign-up`, `/reset`, `/profile`, `/profile/review`,
   `/preferences`, `/jobs`, `/jobs/[jobId]`, `/jobs/[jobId]/match`,
   `/applications`, `/applications/[applicationId]`, `/settings`, `/privacy`,
   `/terms`.
2. Record critical/serious violations and fix to zero; keep moderate/minor
   findings with a written rationale.
3. Keyboard-only pass: tab order, focus visibility, skip link, dialogs/tooltips,
   status selects, form errors, delete confirmation.
4. NVDA smoke (Windows, Chrome/Firefox): announce headings/landmarks, sign-in
   form, job feed cards, evidence chips expansion, generation progress/errors,
   export gate warnings, account deletion confirmation.
5. Re-run after any UI change; add the results date and build/commit to the
   release evidence.

## Observability and budget notes

- Log scrubbing (`redactForLog` / `logFailure`) is covered by tests; no raw CV
  text or emails should reach application logs.
- Sentry and provider spend/uptime alerts are **not installed** in code; they
  must be configured in Vercel/Neon/Anthropic/OpenAI/Brevo dashboards before
  launch (see `docs/SECURITY_CHECKLIST.md`).
- Bundle budget runs in CI via `npm run size:check` after the production build.
