# Deployment guide (Vercel and Netlify)

ApplyPilot can run on Vercel, on Netlify, or on both at the same time against
the same Neon Postgres database. This guide covers the environment, storage,
and cron choices so a dual deployment does not split files or run cleanup jobs
twice.

Do not push or deploy until the owner explicitly approves it.

## 1. What both hosts need

Set the same values on every production host (and preview environments if you
use them):

| Variable | Notes |
|---|---|
| `DATABASE_URL` | Neon pooled Postgres connection string. Use the **same** database for both hosts. |
| `BETTER_AUTH_SECRET` | 32+ random characters. The same value across hosts only if sessions should be accepted on both; otherwise set a different secret per host. |
| `BETTER_AUTH_URL` | The public origin for that host (for example `https://applypilot.example` or its `*.vercel.app` / `*.netlify.app` URL). |
| `NEXT_PUBLIC_APP_URL` | Same public origin as `BETTER_AUTH_URL` for that host. Email links and origin checks use it. |
| `EMAIL_FROM` | Verified sender address. |
| `BREVO_API_KEY` or `RESEND_API_KEY` | One email provider. |
| `STORAGE_PROVIDER` + provider credentials | Pick one provider (see §2). Required for CV uploads, exports, and account deletion cleanup. |
| `CRON_SECRET` | 16+ random characters. Must match the secret used by whichever scheduler calls the cron routes. |
| `ADMIN_EMAILS` | Comma-separated operator emails for `/admin/metrics` and `/admin/jobs`. |
| `ADMIN_SECRET` | 16+ random characters for bearer access to `/api/admin/metrics` and `/api/admin/jobs/import`. |
| `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `LLM_PROVIDER` | AI drafting/matching providers (see `docs/IMPLEMENTATION_PLAN.md`). |
| `ENABLE_DESIGN_GALLERY` | Leave unset/false in production. |

Run database migrations **once** from a machine that can reach Neon port 5432
(`npm run db:migrate:neon`), not from both hosts. Seed or import the curated job
catalog once, then revalidate via the cron route or `--revalidate`.

## 2. File storage choices

Storage is selected by `STORAGE_PROVIDER` (`vercel-blob`, `netlify-blobs`, or
`r2`), falling back to the first configured provider in that order when the
variable is unset. Explicitly setting `STORAGE_PROVIDER` is recommended so a
leftover token cannot silently change where files live.

| Provider | Required variables | Where it works | Notes |
|---|---|---|---|
| Vercel Blob | `BLOB_READ_WRITE_TOKEN` | Vercel or any Node host | Uses short-lived signed PUT/GET URLs. |
| Netlify Blobs | Automatic inside Netlify Functions; for local/other hosts `NETLIFY_SITE_ID` + `NETLIFY_AUTH_TOKEN` | Netlify (other hosts only with a site ID and personal access token) | No presigned URLs. Uploads/downloads go through `/api/storage/upload` and `/api/storage/download`, which require a signed-in session, check the `users/<userId>/` key prefix, allow only PDF/DOCX uploads up to 10 MB, and serve downloads as safe attachments. |
| Cloudflare R2 or S3-compatible | `R2_ACCOUNT_ID` (or `R2_ENDPOINT`), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`; optional `R2_REGION` (default `auto`) | Vercel, Netlify, or any Node host | Uses S3 presigned PUT/GET URLs with a 15-minute ceiling. Uploads pin the content type and exact declared size. |

### Dual Vercel + Netlify deployment

If both hosts serve the same users, both must point at the **same storage
backend** or a file uploaded through one host will not be readable by the
other:

- **Recommended:** Cloudflare R2 (or another S3-compatible bucket) configured
  on both Vercel and Netlify with the same `R2_*` values and
  `STORAGE_PROVIDER=r2`.
- Vercel Blob also works from Netlify if the same private store token is set
  in both projects, but the token and bandwidth are tied to Vercel.
- Do **not** use Netlify Blobs for data that Vercel must read (unless you
  deliberately point both at the same Netlify site with a personal access
  token). Keep Netlify Blobs for a Netlify-only deployment.

R2 bucket setup:

1. Create a private bucket (no public access).
2. Create an API token limited to Object Read & Write on that bucket.
3. Add a bucket CORS rule allowing your app origins, methods `GET`, `PUT`,
   `HEAD`, and allowed headers `content-type`, so browser uploads to the
   presigned PUT URL succeed.
4. Set `STORAGE_PROVIDER=r2` and the `R2_*` variables on every host that serves
   the app.

## 3. Crons

There are two cron routes, both protected by `Authorization: Bearer
$CRON_SECRET`:

- `/api/cron/purge` — deletes closed accounts and sweeps 365-day audit rows.
  Fails closed (`500 storage_not_configured`) if no storage provider is
  configured, so rows are never removed while CV files remain.
- `/api/cron/jobs` — expires jobs whose `expires_at` has passed and revalidates
  the job feed cache.

Choose **one** scheduler host:

- **Vercel:** `vercel.json` schedules both routes daily at 03:00 and 04:00 UTC.
  Leave `NETLIFY_CRONS_ENABLED` unset/false on Netlify.
- **Netlify:** set `NETLIFY_CRONS_ENABLED=true` on Netlify only. The scheduled
  functions in `netlify/functions/` call the same routes using the site URL and
  `CRON_SECRET`. If Vercel is also deployed, remove the `crons` array from
  `vercel.json` (or do not run Vercel Cron) so each job runs once.

Both hosts must still have `CRON_SECRET` set to the same value if both accept
the routes, even when only one host schedules them.

## 4. Vercel deployment

1. Import the repository into Vercel (the existing linked project is
   `chiamaka3/applypilot`).
2. Add the environment variables from §1 and the chosen storage provider from
   §2 to Production (and Preview if used).
3. Keep `vercel.json` for the cron schedules unless Netlify is the scheduler.
4. Deploy only after the owner approves. Run the post-deploy smoke checks in
   `docs/RELEASE_CHECKLIST.md` §4.

## 5. Netlify deployment

`netlify.toml` builds with `npm run build`, publishes `.next`, uses
`@netlify/plugin-nextjs`, and loads scheduled functions from
`netlify/functions/`.

1. Create a Netlify site linked to the repository.
2. Add the environment variables from §1 and the chosen storage provider.
   For Netlify Blobs inside Netlify Functions no extra blob credentials are
   normally needed; the runtime provides them. For local or preview testing
   outside the Netlify runtime, set `NETLIFY_SITE_ID` and
   `NETLIFY_AUTH_TOKEN`.
3. Set `BETTER_AUTH_URL` and `NEXT_PUBLIC_APP_URL` to the Netlify site's
   production URL (or custom domain).
4. Set `NETLIFY_CRONS_ENABLED=true` only if Netlify is the cron host (see §3).
5. Deploy only after owner approval, then run the smoke checks against the
   Netlify URL. Note that Netlify deploy previews use different origins; update
   env values there if you test auth/email flows on previews.

## 6. Notes for a dual deployment

- **Same database:** both hosts must share the same Neon `DATABASE_URL` if
  users are expected to see the same accounts/applications. Run migrations
  once.
- **Same storage:** use R2 (recommended) or the same Vercel Blob store. Never
  split storage between hosts.
- **Auth origins:** Better Auth sessions are cookies scoped to each hostname.
  Signing in on Vercel does not sign you in on Netlify; that is acceptable for
  testing, but pick one canonical production domain for emails and tell testers
  which URL to use. Set each host's `BETTER_AUTH_URL` /
  `NEXT_PUBLIC_APP_URL` to its own origin, or put both behind one custom domain
  if you need a single sign-in origin.
- **Emails:** verification/password-reset links use the host that sent them.
  Verify the sender domain once with Brevo/Resend; either host can send once
  the key and sender are configured.
- **Crons:** only one scheduler should be enabled (see §3).
- **Privacy notice:** `src/app/(marketing)/privacy/page.tsx` lists hosting and
  storage processors. Before going live, confirm the wording matches the
  providers you actually enabled, and have the legal/NDPA review updated if
  you add Netlify or Cloudflare R2 as processors.
- **Billing and alerts:** configure spend/usage alerts and uptime monitoring on
  every provider you enable, including both hosts, Neon, and the storage
  provider.

## 7. Local verification before deploying

```bash
npm ci
npm run verify
npm run db:check
npm run secret:scan
npm run audit:prod
npm run size:check
```

Automated accessibility and Lighthouse checks are optional and need local
tooling/browsers:

- `npx playwright install chromium` then `npm run test:e2e` (public-route axe
  checks; authenticated routes still need a session-backed/manual run).
- `npm run audit:lighthouse -- --url <deployed-url>` requires the Lighthouse
  CLI and a Chromium binary; the script fails clearly if they are missing
  rather than reporting unmeasured results.
