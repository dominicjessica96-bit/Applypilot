# Rollback runbook

The pilot runs on Vercel and/or Netlify with a shared Neon Postgres database and
one shared private object store (Vercel Blob, Netlify Blobs, or S3-compatible
R2). Application rollbacks are instant; database changes are **forward-only**
and use compensating migrations. Never edit a migration that has already been
applied.

## Decide

| Situation                                            | Action                                                                                             |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Bad deploy, schema unchanged                         | Vercel instant rollback to the previous good deployment                                            |
| Bad deploy with a new backwards-compatible migration | Roll back the app, leave the schema in place                                                       |
| Migration broke a query or performance               | Ship a forwarding/compensating migration; do not delete applied rows                               |
| Secret leaked                                        | Rotate the secret and redeploy; do **not** roll back to a deployment that still has the old secret |
| Storage/billing outage                               | Roll back only if the app caused it; otherwise restore the provider service and re-run crons       |

## Application rollback (Vercel)

1. Open the Vercel project (`chiamaka3/applypilot`) → **Deployments**.
2. Find the last deployment with a green build and known-good behaviour.
3. Use **Promote to Production** (or from the CLI: `vercel rollback <deployment-url>`,
   or `vercel rollback` to go to the previous deployment).
4. Vercel assigns the production domain to that deployment within seconds.
5. Verify immediately:
   - `GET /api/health` returns ok.
   - Sign-in works on `https://applypilot-plum-one.vercel.app`.
   - `GET /api/admin/metrics` with the admin bearer secret returns JSON.
   - An export still works (or returns a clear `storage_unavailable` if Blob is
     down), and `/api/cron/purge` still rejects unauthorised requests.
6. If the rolled-back deployment predates a required environment variable, add
   it in Vercel → Settings → Environment Variables and redeploy rather than
   disabling the feature.

### Application rollback (Netlify)

1. Open the Netlify site **Deploys** page.
2. Find the last deploy with known-good behaviour and use **Publish deploy** /
   **Roll back to this deploy** (or run `netlify deploy --prod` from the last
   known-good commit).
3. Verify `/api/health`, sign-in, an export, and that `/api/cron/purge` rejects
   unauthorised requests on the Netlify URL.
4. Environment variables are shared across deploys; update them in Site
   configuration and redeploy if the rolled-back build needs different values.

If both hosts are live, roll back **both** to compatible commits so schema and
storage expectations stay aligned.

### Rollback does not change these

- Environment variables and secrets (rotate or update them explicitly).
- Database schema or data.
- Stored objects in the configured bucket (Vercel Blob, Netlify Blobs, or R2).
- Cron schedules in `vercel.json` or `netlify/functions/*` / `NETLIFY_CRONS_ENABLED`.

## Database migrations

Current forward migrations are in `drizzle/`:

| Migration                         | Purpose                                                 | Rollback posture                                                                                                                            |
| --------------------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `0003_phase5_match_analyses.sql`  | Fit-analysis cache table                                | Leave in place on app rollback; only drop if no code reads it                                                                               |
| `0004_lonely_doctor_spectrum.sql` | Artifact revisions / supporting schema                  | Leave in place; forward-fix                                                                                                                 |
| `0005_safe_mesmero.sql`           | `audit_events_created_at_idx` index for retention sweep | Safe to leave; if it causes an unexpected write slowdown, ship a compensating migration `DROP INDEX IF EXISTS audit_events_created_at_idx;` |

Rules:

- Migrations are applied with `npm run db:migrate:neon` (or
  `npm run db:migrate` locally). On Vercel, migrations are run manually from a
  machine with `.env.neon`; they are not part of the build.
- Before a production migration, take a Neon branch/snapshot (or confirm PITR is
  enabled) and record it in the release checklist.
- To reverse a migration, create a new SQL file with the next number and apply
  it. Never modify `drizzle/meta/_journal.json` history or delete an applied SQL
  file.
- If a migration must be rolled back while old code is live, make the
  compensating migration additive/backwards-compatible first, then roll back the
  app.

## Secret rotation as a rollback

If a deployment exposed a secret, rollback is insufficient because the old
deployment also contains it:

1. Rotate at the provider (Neon, the configured storage provider, Brevo/Resend, Anthropic/OpenAI).
2. Update environment variables on every host that serves the app (Vercel and
   Netlify Production, plus Preview if used).
3. Redeploy the current good commit so the new env is picked up.
4. Rotating `BETTER_AUTH_SECRET` signs everyone out; tell testers to sign in
   again. Rotating `CRON_SECRET` requires the same value in Vercel's cron
   configuration and any local scripts.
5. Follow `docs/runbooks/incident-response.md` for evidence and notification.

## Feature controls

- `ENABLE_DESIGN_GALLERY` is read at build time; leaving it unset keeps
  `/design` as a 404.
- `LLM_PROVIDER` can pin `anthropic`, `openai`, or `fixture`. For incident
  containment, pin to the healthy fallback provider or remove the compromised
  provider key; `fixture` is for tests only.
- Rate limits and generation quotas are in-memory per server instance. A
  multi-instance deployment needs a shared limiter (for example Upstash Redis)
  before relying on them for abuse control.

## Rollback drill (required before launch)

The release criteria require the rollback path to be tested. Do this once on a
preview deployment or during a low-traffic window and record the timestamp,
deployment URLs, and verification results in `docs/RELEASE_CHECKLIST.md`:

- [ ] Promote the previous production deployment to production.
- [ ] Confirm `/api/health`, sign-in, and an authenticated page work.
- [ ] Promote the current deployment back.
- [ ] Confirm `npm run db:check` and the production build are still green for the
      restored commit.
- [ ] Record any gaps (missing env var, cron secret mismatch) and fix them.
