# Release checklist (Phase 9)

This checklist covers `docs/IMPLEMENTATION_PLAN.md` §37 and §44 and the PRD §16
release criteria. It is split into **automated gates** (can be run now) and
**human/external validation** (must be completed with real people, real
vacancies, or a deployed URL — never fabricated).

> Status at the end of Phases 8–9: all code phases are complete and verified
> locally. Nothing has been deployed or pushed yet; deployment waits for the
> owner's explicit go-ahead. Human validation items below are intentionally
> open.

## 1. Automated gates (must pass before every deploy)

- [ ] `npm ci`
- [ ] `npm run format:check`
- [ ] `npm run lint`
- [ ] `npm run typecheck`
- [ ] `npm run test` (includes two-user isolation, deletion, export, auth
      hardening, prompt-injection, and §23 failure-injection suites)
- [ ] `npm run db:check`
- [ ] `npm run secret:scan`
- [ ] `npm run audit:prod` (no unaccepted high/critical production dependency findings; the documented `domutils` email-rendering exception in `scripts/audit-prod.mjs` is reviewed)
- [ ] `npm run build`
- [ ] `npm run size:check` (client JS within budget)
- [ ] `npm run verify` passes end-to-end.
- [ ] `npm run db:generate` produces no diff (schema and migrations in sync).

CI (`.github/workflows/ci.yml`) runs `db:check`, `secret:scan`, `audit:prod`,
`lint`, `typecheck`, `test`, `build`, and `size:check` on every push/PR to
`main`.

## 2. Configuration and environment

Set these in every host project you deploy (Vercel and/or Netlify; Production,
and Preview if used). See `docs/DEPLOYMENT.md` for the full matrix.

| Variable | Requirement |
|---|---|
| `DATABASE_URL` | Neon pooled connection string (produces Postgres mode); same database for both hosts |
| `BETTER_AUTH_SECRET` | 32+ random characters (`openssl rand -base64 32`); production refuses to start without it |
| `BETTER_AUTH_URL` | Deployed origin for that host, e.g. `https://applypilot-plum-one.vercel.app` or the Netlify URL |
| `NEXT_PUBLIC_APP_URL` | Same deployed origin as `BETTER_AUTH_URL` |
| `STORAGE_PROVIDER` + credentials | One of: `vercel-blob` + `BLOB_READ_WRITE_TOKEN`, `netlify-blobs` (`NETLIFY_SITE_ID`/`NETLIFY_AUTH_TOKEN` outside Netlify), or `r2` + `R2_*`; use R2 and the same bucket for dual hosting |
| `BREVO_API_KEY` + `EMAIL_FROM` **or** `RESEND_API_KEY` + `EMAIL_FROM` | Transactional email for verification, reset, deletion confirmation |
| `CRON_SECRET` | 16+ random characters; Vercel Cron or the Netlify scheduled functions send it as a Bearer token |
| `NETLIFY_CRONS_ENABLED` | `true` on Netlify only when Netlify is the single cron host; otherwise unset/false |
| `ADMIN_EMAILS` | Comma-separated operator emails allowed on `/admin/metrics` and `/admin/jobs` |
| `ADMIN_SECRET` | 16+ random characters for `Authorization: Bearer` on `/api/admin/metrics` and `/api/admin/jobs/import` |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` | Primary generation provider plus fallback (see `LLM_PROVIDER`, `LLM_MODEL_*`) |
| `LLM_PROVIDER` (optional) | `anthropic`, `openai`, or `fixture`; set explicitly if you want to pin a provider |
| `ENABLE_DESIGN_GALLERY` | Leave unset/false in production |

- [ ] All variables present for the target environment(s).
- [ ] No `.env*` file (other than `.env.example`) is committed; `secret:scan` is clean.
- [ ] Storage bucket/store is **private** and only one storage backend is shared by every host that serves users.
- [ ] Only one host has cron scheduling enabled (Vercel `vercel.json` or Netlify `NETLIFY_CRONS_ENABLED=true`).
- [ ] Sender address/domain verified with Brevo or Resend (SPF/DKIM/DMARC if using a domain).
- [ ] Provider spend alerts and uptime checks configured (see `docs/SECURITY_CHECKLIST.md`).

## 3. Database and migrations

Migrations are forward-only. Applied so far: `0000`–`0005`, including:

- `0003_phase5_match_analyses.sql` — fit analysis cache
- `0004_lonely_doctor_spectrum.sql` — artifact revisions/supporting schema
- `0005_safe_mesmero.sql` — `audit_events_created_at_idx` index for the 365-day
  retention sweep

Before deploying:

- [ ] Take a Neon branch/snapshot (or confirm point-in-time recovery) and record
      its name/time in the release notes.
- [ ] Run `npm run db:migrate:neon` from a machine with `.env.neon` (VPN/network
      must allow port 5432 to Neon).
- [ ] Confirm `drizzle.__drizzle_migrations` includes 0003, 0004, and 0005.
- [ ] Seed/curate the catalog after migrating: `npm run db:seed:jobs -- --hosted`
      or `npm run db:import-jobs -- --hosted --file <curated.csv>`, or upload a
      reviewed CSV at `/admin/jobs` as an admin.
- [ ] Trigger cache revalidation (`vercel crons run /api/cron/jobs`,
      `netlify functions:invoke jobs-scheduled`, or `--revalidate`).

## 4. Post-deploy smoke checks

Run against the deployed URL after the first deploy or any redeploy:

- [ ] `GET /api/health` returns ok.
- [ ] `curl -I https://<domain>/` shows the security headers from
      `src/lib/security/headers.ts`: `Content-Security-Policy`,
      `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`,
      `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`,
      `Cross-Origin-Opener-Policy`.
- [ ] Production CSP contains no `'unsafe-eval'` and includes
      `upgrade-insecure-requests`.
- [ ] Sign up with a real inbox, receive the verification email, sign in.
- [ ] Upload a real CV, confirm extracted facts, verify the career profile.
- [ ] Save preferences, open the job feed, confirm source links open the
      original posting and expired jobs are labelled/hidden.
- [ ] Run a match analysis and a generation; confirm the workspace shows
      evidence IDs and the grounding report.
- [ ] Export DOCX and PDF, open both (Word/Google Docs + PDF reader), copy as
      text.
- [ ] Open the apply link (external official URL), mark as applied, confirm the
      tracker status transition.
- [ ] Download `/api/account/export`; confirm JSON attachment, `no-store`, and
      that another account's data is absent.
- [ ] Request account deletion on a throwaway account; confirm access is revoked
      immediately. After 24h trigger `vercel crons run /api/cron/purge` (or the
      Netlify function / `npm run db:purge -- --hosted`) and confirm DB rows,
      stored objects, and verification rows are gone and the confirmation email
      was sent.
- [ ] `curl -H "Authorization: Bearer $ADMIN_SECRET" https://<domain>/api/admin/metrics`
      returns aggregate JSON and `no-store`; without the secret it returns 401;
      `/admin/metrics` returns 404 for a non-admin account. `/admin/jobs` renders
      for an admin and 404s for a non-admin; a dry-run upload previews without
      publishing and a real upload updates the catalog.
- [ ] Unauthorized `POST /api/applications/<id>/export` without browser origin
      headers returns `403 forbidden_origin`; another user's application returns
      404.
- [ ] `/api/cron/purge` without `Authorization` returns 401.
- [ ] Placeholder `.env`/provider keys are not echoed in logs.
- [ ] Rollback drill completed and recorded (`docs/runbooks/rollback.md`).

## 5. Human / external validation (not yet performed)

These are required by the plan and PRD §16 and cannot be done by code changes.
Record evidence (dates, links, notes) below; do not invent numbers.

### Job curation

- [ ] Finalize 20–50 real, current postings.
- [ ] Verify every `source_url` resolves to a live original posting.
- [ ] Check expiry dates and run `npm run db:seed:jobs` / `db:import-jobs`.
- [ ] Confirm stale/expired postings are labelled or hidden by the daily cron.
- Evidence: _pending_ (curated CSV path, date verified, reviewer).

### Tester sessions

- [ ] Recruit 4–5 testers from survey respondents (cut line: 3 with documented
      rationale).
- [ ] Record consent and share the onboarding script.
- [ ] Run scripted sessions: CV → job → match → tailor → export → mark applied.
- [ ] For each tester record: completion (assisted/unassisted), time, errors,
      corrections, unsolicited feedback, rating on discovery quality, and
      whether they would submit after edits.
- [ ] Record every draft grounding issue surfaced; final reviewed outputs must
      have zero unresolved fabricated claims.
- [ ] Post-export one-question survey.
- [ ] Track repeat use: second application marked applied within 14 days.
- Evidence: _pending_ (feedback log, dates).

### Timing comparison

- [ ] Measure the same task manually (CV tailoring + cover letter + applying to
      one vacancy) for each tester or for a representative baseline.
- [ ] Compare median times: target ≥ 40% reduction.
- [ ] Record the raw timings and how they were measured.
- Evidence: _pending_ (baseline vs ApplyPilot timings).

### Metrics snapshot

- [ ] Capture `/admin/metrics` and `/api/admin/metrics` after testers use the
      deployed app (aggregate counts only; no fabricated numbers).
- [ ] Record grounding block counts, exports, data exports, applications by
      status.
- Evidence: _pending_ (timestamped snapshot).

## 6. PRD §16 release criteria

| Criterion | Status | Notes |
|---|---|---|
| All P0 requirements work on a deployed URL | Pending deploy | Code complete and locally verified; deploy awaits owner approval |
| One user completes the full workflow with a real vacancy | Human task | Requires real vacancy + tester |
| Generated application contains no unresolved fabricated claims | Automated gate done | Grounding gate blocks export (`tests/prompt-injection.test.ts`, `tests/export-route.test.ts`); real-output audit pending tester sessions |
| CV deletion, access isolation, and failure handling tested | Done locally | `tests/account-deletion.test.ts`, `tests/repositories.test.ts`, `tests/account-export.test.ts`, `tests/export-route.test.ts`, `tests/failure-injection.test.ts`; end-to-end deployed deletion smoke pending |
| Job cards show original sources; stale jobs handled | Done locally | Cards link source URL; expiry cron `/api/cron/jobs`; curation/verification pending |
| Documented user feedback + before/after task-time comparison | Human task | Pending tester sessions |
| Privacy notice, terms, consent, deletion flow live | Partial | `/privacy`, `/terms`, consent, export, and deletion exist; legal review and live deployment pending |
| Monitoring, alerts, backups, rollback tested | Partial | Rollback runbook + health/metrics endpoints exist; provider alerts, uptime check, backup restore, and rollback drill pending operator |
| Demo Day script and metrics snapshot ready | Pending | Depends on tester sessions and deployed metrics |

## 7. Demo Day / release sign-off

- [ ] Demo script written (problem, live workflow with a fixture/consented CV,
      truthful-grounding demo, time-saved numbers, limitations).
- [ ] Release notes list migrations (`0003`–`0005`), env vars, and rollback
      instructions.
- [ ] Evidence folder complete: feedback log, timing comparison, metrics
      snapshot, security checklist, perf/a11y report, rollback drill result.
- [ ] Owner sign-off (name/date): _pending_.

## 8. Explicitly deferred

- Production deploy and Neon migration: do not run until the owner gives the
  go-ahead after all phases.
- Post-MVP items in `docs/IMPLEMENTATION_PLAN.md` §46 (autofill extension,
  approval-controlled submission, saved searches, embeddings, payments, etc.).
- Feature freeze applies after launch blockers are fixed; no new features during
  validation.
