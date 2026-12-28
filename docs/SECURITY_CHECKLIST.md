# Security checklist (Phase 8)

Maps to `docs/IMPLEMENTATION_PLAN.md` §40. Statuses were verified against the
code and test suite at the end of Phase 8; items that require a human, an
external service, or a launch-time action are marked **Pending**.

Legend: **Done** = implemented and covered by automated tests or a concrete
configuration; **Partial** = code exists with a documented gap; **Pending** =
operator/human action not yet performed.

## Authentication and sessions

| Item | Status | Evidence / notes |
|---|---|---|
| Auth cookies `HttpOnly`, `Secure`, `SameSite=Lax` | Done | `src/lib/auth.ts` sets `defaultCookieAttributes` and `advanced.useSecureCookies = env.isProduction`. `tests/auth-hardening.test.ts` asserts `HttpOnly` + `SameSite=Lax`, and expired sessions stop working. |
| Session expiry and tamper rejection tested | Done | `tests/auth-hardening.test.ts` sets `expiresAt` in the past and expects `null`; flips the cookie signature and expects `null`. |
| Email verification required before sign-in | Done | `emailAndPassword.requireEmailVerification: true` in `src/lib/auth.ts`; sign-in flow redirects to verification. |
| Password reset revokes existing sessions | Done | `revokeSessionsOnPasswordReset: true` in `src/lib/auth.ts`. |
| Reset/verification token expiry | Done | Reset token 30 minutes (`resetPasswordTokenExpiresIn`); Better Auth default verification expiry. |
| Trusted origins | Done | `trustedOrigins` is a deduped list of `NEXT_PUBLIC_APP_URL`/`BETTER_AUTH_URL`. |
| Auth brute-force rate limits | Done | `rateLimit.customRules`: sign-in 10/60s, sign-up 5/600s, reset request 3/900s, verification email 3/900s, reset-password 5/900s; global 100/60s. |
| Session refresh in `proxy.ts` | Not applicable | `proxy.ts` is cookie-only optimistic redirect and is **not** an authorization boundary. Every protected page/action calls `requireSession()`, which validates the session through Better Auth. Stale cookies cannot create redirect loops (tested behaviour in `src/lib/session.ts`). |
| Password storage | Done | Better Auth hashes passwords; password is never logged or returned. Password length 8–128. |

## Authorization and data isolation

| Item | Status | Evidence / notes |
|---|---|---|
| Every repository query scoped by `userId` | Done | `src/lib/repositories/*`; two-user isolation tests in `tests/repositories.test.ts`, `tests/account-export.test.ts`, `tests/export-route.test.ts`. |
| Never trust a client `userId` | Done | Server actions derive the user from `requireSession()`; route handlers use `getSession()`. |
| Protected pages and server actions call `requireSession()` | Done | Layouts/pages under `src/app/(app)` and actions check the session; `proxy.ts` is defence-in-depth only. |
| Cross-account export returns 404 | Done | `tests/export-route.test.ts` — another user's application id returns 404. |
| Admin metrics gated by role and secret | Done | `src/lib/admin/auth.ts`: `ADMIN_EMAILS` session allowlist (case-insensitive) or constant-time `Authorization: Bearer $ADMIN_SECRET`; non-admins get 401 on the API and 404 on `/admin/metrics`. `tests/admin-metrics.test.ts`. |
| Two-user authorization suite green | Done | Full Vitest run covers repositories, exports, account export, and account deletion. |

## Input validation, uploads, and request safety

| Item | Status | Evidence / notes |
|---|---|---|
| Zod validation at every boundary | Done | Server actions, API routes, import CSV (`src/lib/jobs/csv.ts`), auth fields. |
| Upload magic-byte checks (not filename/declared type) | Done | `src/lib/cv/extract.ts` `detectCvMime` (`file-type`); `tests/cv-extract.test.ts`. |
| Upload size cap (10 MB) | Done | `MAX_CV_BYTES` in `src/lib/cv/extract.ts`; presigned upload is also capped (10-minute URL TTL, max 10 MB in `src/lib/storage/blob.ts`). |
| PDF page cap (10 pages) | Done | `MAX_CV_PAGES`. |
| DOCX zip-bomb protection | Done | `assertSafeDocxArchive` rejects >512 entries, >64 MB total uncompressed, >32 MB per entry, and >200:1 ratio over 1 MB without decompressing. `tests/cv-extract.test.ts`. |
| Password-protected PDFs rejected clearly | Done | `/Encrypt` detection returns `password_protected`. `tests/cv-extract.test.ts`. |
| SSRF-safe fetching | N/A for user URLs | URL paste is not implemented (text paste only). Catalog import only fetches fixed, hard-coded provider endpoints in `src/lib/jobs/sources.ts`; `source_url` values are validated as http(s) without embedded credentials (`src/lib/jobs/csv.ts`). |
| Open redirects / unsafe apply links | Done | `safeExternalUrl` (`src/lib/security/url.ts`) allows only absolute http(s) with no credentials; `safeInternalPath` (`src/lib/security/redirect.ts`) constrains `next` targets. `tests/security-url.test.ts`, `tests/safe-redirect.test.ts`. |
| CSV import injection / malformed rows | Done | CSV rows validated and reported with line numbers; URLs restricted to http(s). `tests/jobs-csv.test.ts`. |

## Prompt injection and AI safety

| Item | Status | Evidence / notes |
|---|---|---|
| Untrusted job text sanitised, truncated, and fenced | Done | `sanitizeUntrustedText` + `wrapUntrusted` in `src/lib/generation/service.ts` wrap job title/description in `<untrusted_job_title>` / `<untrusted_job_description>` and facts in `<verified_facts>`; escape/control chars neutralised. |
| Prompt rule to ignore embedded instructions | Done | Rule 7 added to `GROUNDING_RULES`; prompt version bumped to `gen-v2` (`GENERATION_PROMPT_VERSION`). |
| Grounding gate blocks export on fabricated claims | Done | `validateGrounding` + `ExportError("export_blocked")`; `tests/export-route.test.ts`, `tests/prompt-injection.test.ts`. |
| Injection regression suite | Done | `tests/prompt-injection.test.ts` covers tag break-out, control chars, fact fencing, and fabricated-claim blocking. |
| Human red-team of hidden-text CVs | Pending | Needs a manual session with adversarial CVs (white text, metadata injection) before launch; add any new payloads as tests. |

## Web security headers and CSRF

| Item | Status | Evidence / notes |
|---|---|---|
| Content-Security-Policy on every route | Done (with documented deviation) | `src/lib/security/headers.ts` applied via `next.config.ts`. Uses static headers with `'unsafe-inline'` for scripts/styles instead of per-request nonces because `cacheComponents`/PPR requires static rendering; `'unsafe-eval'` is development-only; `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`; `upgrade-insecure-requests` in production. `tests/security-headers.test.ts`. |
| HSTS in production | Done | `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` only when `NODE_ENV=production`. |
| `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP | Done | Applied globally in `next.config.ts`; covered by `tests/security-headers.test.ts`. |
| CSRF / origin check on cookie-authenticated mutations | Done | Export POST (`src/app/api/applications/[applicationId]/export/route.ts`) rejects cross-origin, `null`, malformed, and missing browser headers with `403 forbidden_origin` (`src/lib/security/origin.ts`). Server actions rely on Next.js built-in origin protection plus session checks. |
| Security headers visible on a deployed URL | Pending | Verify with `curl -I` after deployment (see `docs/RELEASE_CHECKLIST.md`). |

## Rate limits, quotas, and abuse controls

| Item | Status | Evidence / notes |
|---|---|---|
| Auth rate limits | Done | See authentication table. |
| Export rate limit | Done | 30/hour per user in `src/lib/exports/service.ts`; tested (`tests/export-route.test.ts`, `tests/export-service.test.ts`). |
| Account data export limit | Done | 5/hour per user in `src/app/api/account/export/route.ts`; tested. |
| Generation quota | Done | 20 drafts/hour per user (`src/lib/generation/quota.ts`), checked after authorization; friendly retry message. `tests/failure-injection.test.ts`. |
| Shared limiter for multi-instance deployment | Pending / known limitation | Limits are in-memory per server instance (adequate for single-instance pilot). Move to Upstash Redis before scaling out. |
| Turnstile / CAPTCHA | Not implemented (optional) | Better Auth rate limits are the current control. |

## Privacy, deletion, export, retention

| Item | Status | Evidence / notes |
|---|---|---|
| Full deletion purges storage, DB rows, tokens | Done | `purgeDeletedAccounts` (`src/lib/repositories/accounts.ts`): deletes user Blob objects, then in one transaction removes applications, pasted jobs, the auth user (cascading to profile, career profile/facts/snapshots, CV rows, preferences, sessions, artifacts, analyses), and `verification` rows keyed by email. `tests/account-deletion.test.ts`. |
| Deletion fails safe when storage cleanup fails | Done | Account is left for the next run so files are never orphaned; cron fails closed if `BLOB_READ_WRITE_TOKEN` is missing. `tests/account-deletion.test.ts`, `tests/cron-purge.test.ts`. |
| Deletion confirmation email (best-effort) | Done | `sendAccountDeletedEmail` (`src/lib/email/auth-emails.tsx`); email failure is logged (redacted) and does not undo the purge. Tested. |
| Retention jobs | Done | Daily cron runs account purge (24h after request) and removes audit events older than 365 days (`sweepExpiredAuditEvents`). `scripts/purge-deletions.ts` mirrors it for manual runs. |
| Data export (JSON) | Done | `GET /api/account/export` (`src/app/api/account/export/route.ts`) returns a `no-store` attachment of the signed-in user's data; excludes storage keys, password hashes, and session tokens. `tests/account-export.test.ts`. |
| Privacy settings and notices | Done (draft legal text) | Settings page has Export and Delete cards; `/privacy` documents subprocessors, retention, rights, security, and the 12-month audit retention. Legal review by counsel is **Pending**. |
| Audit trail for sensitive actions | Done | `recordAuditEvent` on sign-up/sign-in/deletion request/data export/application events/artifact export. Metadata excludes CV text and emails. |
| Audit rows survive account deletion unlinked | Done | `user_id` FK is set null on delete; tested in `tests/account-deletion.test.ts`. |

## Logging, observability, and incident response

| Item | Status | Evidence / notes |
|---|---|---|
| Log scrubbing for emails, tokens, IPs, secrets | Done | `redactForLog` / `logFailure` (`src/lib/security/log.ts`); used by purge cron, account export, export route, and purge repository. `tests/security-headers.test.ts`. |
| No raw CV/cover-letter content in logs | Done (by convention + tests) | Failure paths log error type/message only; avoid adding raw payload logging. |
| Sentry / third-party error monitoring with PII scrubbing | Pending | Not installed for the pilot. Console logs are scrubbed; enable Sentry with `beforeSend` scrubbing or Vercel log drains before launch if required. |
| Aggregate metrics endpoint | Done | `GET /api/admin/metrics` + `/admin/metrics`; no personal data. `tests/admin-metrics.test.ts`. |
| Budget alerts / uptime monitor | Pending | Configure provider spend alerts (Anthropic/OpenAI, Neon, Vercel) and an uptime check against `/api/health` and `/api/admin/metrics` with `ADMIN_SECRET` in the operator accounts before launch. |
| Incident runbook | Done | `docs/runbooks/incident-response.md`. |

## Supply chain and CI

| Item | Status | Evidence / notes |
|---|---|---|
| Dependency audit in CI | Done | `scripts/audit-prod.mjs` (`npm run audit:prod`) wraps `npm audit --omit=dev --json`, fails on high/critical findings, and allows only the six listed `domutils` advisories (email template rendering only; user text is escaped, no attacker HTML reaches the parser). `@vercel/blob` was upgraded to 3.0.1 to remove the vulnerable `zod`/`@vercel/oidc` chain and `cross-spawn` was updated to 7.1.2. Moderate findings (e.g. drizzle-kit's `esbuild` dev-server advisory) are reported but below the gate. |
| Secret scan in CI | Done | `scripts/secret-scan.mjs` scans tracked files for high-confidence patterns; runs in CI as `npm run secret:scan`. |
| Migration drift check in CI | Done | `npm run db:check` in CI. |
| Lint, typecheck, tests, production build in CI | Done | `.github/workflows/ci.yml`. |
| Client bundle budget | Done | `scripts/check-bundle.mjs` fails if total client JS > 5 MB or any chunk > 2 MB; runs after build in CI. |
| Least-privilege keys and rotation runbook | Partial | Rotation steps are in `docs/runbooks/incident-response.md`. Provider key scopes must be checked by the operator (e.g. Blob token limited to the private store, model keys separate from personal accounts). |
| GitHub branch protection / required checks | Pending | Enable required status checks for `verify` on `main` in GitHub settings. |

## Legal and compliance (NDPA/NDPR)

| Item | Status | Evidence / notes |
|---|---|---|
| Privacy notice with subprocessors and retention | Done (draft) | `/privacy` updated 28 Dec 2026: Vercel/Neon/Vercel Blob/Brevo or Resend/Anthropic or OpenAI, retention periods, deletion/export rights, NDPC complaint route. |
| Terms, consent, and NDPA/NDPR checklist reviewed by counsel | Pending | Human/legal review required before public launch. |
| Data processing agreement / subprocessor list | Pending | Confirm provider DPAs (Vercel, Neon, Brevo/Resend, Anthropic/OpenAI) and record in the legal folder. |

## Residual risks and launch-time checks

- **CSP nonces**: not used; `'unsafe-inline'` in `script-src` weakens XSS mitigation compared with a nonce-based policy. Revisit if `cacheComponents` can be scoped off for dynamic app pages.
- **In-memory rate limits/quotas**: reset on cold start and are per instance. Acceptable for a single-instance pilot; upgrade before horizontal scaling.
- **Accepted dependency advisories**: `domutils <=4.0.2` (high, no fix available) is reachable only through `@react-email/render` rendering our own escaped React email templates. Re-check this exception on every dependency bump (the audit script fails if a fix becomes available or a new advisory appears). `drizzle-kit`'s `esbuild <=0.24.2` moderate advisory is tooling-only and below the high/critical gate.
- **No Sentry/alerting code**: monitoring and budget alerts are operator-configured services, not code. Verify them on the deployed URL.
- **Manual checks still owed**: axe/keyboard/NVDA audit, Lighthouse mobile run, red-team CV review, deployed header check, rollback drill, and real-user validation. These are tracked in `docs/PERF_A11Y_REPORT.md` and `docs/RELEASE_CHECKLIST.md`.
