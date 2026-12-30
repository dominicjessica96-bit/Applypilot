# Incident response runbook

ApplyPilot handles real CVs, verified career facts, and account emails. This
runbook covers how to detect, contain, and learn from security or availability
incidents. It applies to the pilot deployment (Vercel and/or Netlify + Neon +
private object storage on Vercel Blob, Netlify Blobs, or Cloudflare R2 +
Brevo/Resend + Anthropic/OpenAI).

The operator of the deployment is the incident lead. The privacy contact is
`privacy@applypilot.app`.

## Severity levels

| Level         | Examples                                                                                                                            | Response target                                                                                             |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| S1 — Critical | Confirmed cross-account data access, leaked production secret, mass deletion/export of user data                                    | Contain immediately, notify operator and privacy contact, assess NDPA/NDPR notification duties with counsel |
| S2 — High     | Suspected account takeover, export/purge route failing, storage or database outage, prompt injection producing an ungrounded export | Contain within hours; same-day fix and evidence note                                                        |
| S3 — Medium   | Provider outage/fallback active, elevated AI errors or quota exhaustion, single-account deletion failure                            | Fix in the normal release cycle; track in the issue log                                                     |

## Detection sources

- Vercel and/or Netlify runtime/build logs and deployment alerts.
- `GET /api/health` availability checks.
- `GET /api/admin/metrics` with `Authorization: Bearer $ADMIN_SECRET` for
  aggregate counts (also visible to `ADMIN_EMAILS` at `/admin/metrics`).
- `GET /api/cron/purge` response (`purged`, `failed`, `confirmationsSent`,
  `auditEventsDeleted`) and Vercel Cron history or Netlify scheduled function
  logs.
- CI: `npm run audit:prod`, `npm run secret:scan`, tests, and the production
  build. A red check blocks merge.
- User reports to the operator or `privacy@applypilot.app`.

## Ground rules

- Never paste CV text, emails, session tokens, signed URLs, or API keys into
  chat, issues, or PRs. Use account ids only when necessary.
- Application code logs through `redactForLog` / `logFailure`
  (`src/lib/security/log.ts`), which strips emails, bearer tokens, provider keys,
  IP addresses, and `KEY=value` secret assignments. Do not add raw
  `console.log(error)` calls around user data.
- Preserve evidence before rotating or deleting. Screenshot or copy redacted log
  lines and request ids, not personal data.
- Prefer rolling forward or rotating a secret over silently reverting. See
  `docs/runbooks/rollback.md`.

## Playbooks

### 1. Leaked or suspected secret

1. Rotate the affected credential in the provider dashboard, then update Vercel
   environment variables and redeploy:
   - `BETTER_AUTH_SECRET` — rotating it invalidates every signed session.
   - `BLOB_READ_WRITE_TOKEN` — Vercel Blob store token.
   - `BREVO_API_KEY` / `RESEND_API_KEY`.
   - `CRON_SECRET`, `ADMIN_SECRET`.
   - `ANTHROPIC_API_KEY` / `OPENAI_API_KEY`.
   - Neon database password / connection string (`DATABASE_URL`).
2. Confirm the old value no longer works. For `BETTER_AUTH_SECRET`, verify an
   old session cookie returns `null` from `getSession`.
3. Search redacted logs and provider audit/usage dashboards for misuse in the
   exposure window (especially model spend).
4. Confirm `npm run secret:scan` is clean locally and add a regression check if
   the leak came from source.
5. If personal data may have been accessed, follow the privacy incident steps
   below.

### 2. Suspected account takeover or auth abuse

1. Inspect `audit_events` for the account (sign-in, reset, export, deletion) and
   `session` rows. Keep only ids, timestamps, and actions in notes.
2. Revoke sessions: trigger a password reset (which revokes sessions via
   `revokeSessionsOnPasswordReset`), or delete the user's `session` rows.
3. If multiple accounts are affected, rotate `BETTER_AUTH_SECRET` to sign every
   session out, then redeploy.
4. Confirm Better Auth rate limits are active (`/sign-in/email` 10/min,
   `/sign-up/email` 5/10 min, reset/verification endpoints 3–5 per 15 min). If a
   distributed attack is saturating limits, block at the edge (Vercel firewall)
   as a temporary measure.
5. Notify the account owner through the verified email address.

### 3. Cross-account data exposure (S1)

1. Contain: roll back the deployment (`vercel rollback` or Promote the previous
   deployment in the dashboard) and, if needed, disable the affected route by
   reverting to the last known-good commit.
2. Preserve redacted evidence: request ids, route, timestamps, affected record
   ids. Do not copy CV or cover-letter content.
3. Identify the authorization gap. Every repository query must be scoped by the
   session `user_id`; add a two-user regression test before redeploying.
4. Assess scope and consult counsel on NDPA/NDPR notification. Notify affected
   users through `privacy@applypilot.app` using verified email addresses.
5. Record the incident, root cause, and remediation in the release evidence.

### 4. Prompt injection or ungrounded output

1. The grounding gate blocks export when `groundingReport.canExport` is false.
   If a report says an ungrounded artifact was exported, treat it as S2:
   confirm the artifact, block further export by rolling back, and inspect the
   prompt version (`GENERATION_PROMPT_VERSION`).
2. Add the malicious text as a fixture in `tests/prompt-injection.test.ts` or
   `tests/generation-*.test.ts`.
3. Never bypass grounding to “fix” a generation failure.

### 5. Export, upload, or storage failure

- Export route returns `503 storage_unavailable`; `500 render_failed`; `409`
  for blocked/missing artifacts. Check the configured provider
  (`STORAGE_PROVIDER` plus `BLOB_READ_WRITE_TOKEN`, Netlify Blobs access, or the
  `R2_*` credentials/bucket) and its dashboard status. For Netlify Blobs also
  check the `/api/storage/upload` and `/api/storage/download` route logs; for R2
  check bucket CORS for browser uploads.
- Upload/extraction failures map to `unsupported_type`, `too_large`,
  `too_many_pages`, `password_protected`, `unsafe_file`, `no_text`,
  `unreadable`. `unsafe_file` usually means a DOCX archive guard (entry count,
  uncompressed size, or compression ratio) rejected the file.
- The purge cron deliberately fails closed (`500 storage_not_configured`) when
  storage is unavailable so rows are never deleted while files remain. Restore
  the provider credentials, then re-run `vercel crons run /api/cron/purge`, the
  Netlify purge scheduled function, or `npm run db:purge -- --hosted`.

### 6. Database outage or corrupted migration

1. Check Neon status and the `/api/health` route.
2. If the outage started after a deploy, use the rollback runbook. Migrations are
   forward-only; do not edit applied SQL files.
3. For data loss/corruption, restore from Neon point-in-time recovery/backup
   into a separate branch, verify, then switch `DATABASE_URL`.
4. Re-run the purge/expiry crons after recovery and confirm counts.

### 7. AI cost or quota spike

1. Inspect `/api/admin/metrics` for aggregate usage and check provider spend.
2. If a key is abused, rotate it (playbook 1). If one account is looping, the
   per-user quota (`GENERATION_QUOTA`: 20 drafts/hour) and route rate limits
   should contain it; verify they are active and check the audit trail.
3. Pin the fallback provider (`LLM_PROVIDER=openai` or `anthropic`) if the
   primary is misbehaving, or temporarily remove the primary key to force
   fallback.

### 8. Account deletion or export complaint

1. Verify the account's `profiles.deleted_at` and whether the 24-hour purge ran.
2. Check the purge cron response and logs. If a purge failed, `failed` is
   non-zero and the account row still exists; fix storage/token and re-run.
3. `npm run db:purge -- --hosted` performs the same cleanup manually. Deletion
   also removes `verification` rows keyed by the email and sends a best-effort
   confirmation email; email failure does not undo the purge.
4. Retention: audit events older than 365 days are removed by the same cron.
   Audit rows surviving account deletion have `user_id = null`.
5. Document the request and resolution for the privacy record.

## Privacy incident steps (NDPA/NDPR)

1. Record what data, how many people, and the time window.
2. Notify the operator and `privacy@applypilot.app`; consult counsel on whether
   the Nigeria Data Protection Commission (NDPC) and affected data subjects must
   be notified and within what time.
3. Remediate (rotation, rollback, patch + test), then verify with the security
   checklist tests.
4. Keep a post-incident note: timeline, root cause, containment, notification
   decisions, follow-up actions and owners.

## After-action checklist

- [ ] Root cause identified and fixed with a test that fails without the fix.
- [ ] Credentials rotated where exposure was possible.
- [ ] Affected accounts/records identified using ids only.
- [ ] Notification decision documented (users, NDPC, counsel).
- [ ] Runbook updated with anything that slowed response.
- [ ] `npm run verify`, `npm run audit:prod`, and `npm run secret:scan` pass.
