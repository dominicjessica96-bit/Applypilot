# ApplyPilot pilot templates

These blank templates support Phase 9 tester sessions for the pilot hosted at
**https://applypilott.netlify.app**.

They are designed to be completed with real sessions only. A blank template is
not evidence of validation, and no number may be filled in until it was
actually measured or observed.

## Files

- `01-consent-and-onboarding.md` — consent script, consent record, and
  step-by-step onboarding walkthrough.
- `02-session-feedback.md` — observer notes, workflow results, errors,
  grounding checks, ratings, and follow-up.
- `03-timing-comparison.md` — paired manual baseline vs ApplyPilot timing
  sheet with raw timings and calculation space.

## Before inviting testers

Do not send invitations until the operator gates in
`docs/RELEASE_CHECKLIST.md` are complete. In particular, confirm on the
canonical Netlify host:

- [ ] AI provider keys are configured and a real extraction/generation works.
- [ ] A real-inbox end-to-end smoke passes: sign-up, verification email,
      sign-in, CV upload, profile verification, preferences, job save, fit,
      generation, DOCX/PDF export, account export, and throwaway deletion.
- [ ] Core-flow navigation works, including every fit link.
- [ ] A Neon backup/branch snapshot is recorded before tester data exists.
- [ ] Privacy notice, terms, consent wording, and the deletion flow have been
      reviewed for the pilot.
- [ ] Real email delivery lands in an external inbox (including a spam check),
      and basic spend alerts and uptime monitoring are active.

## Handling completed records

- Copy a blank template to an access-controlled folder **outside this
  repository** before filling it in. Never commit filled records containing
  names, emails, CV text, verification/reset links, passwords, tokens, or
  screenshots that show them.
- Use a participant ID (`P01`, `P02`, …) on feedback and timing sheets. Keep
  the consent record (which needs a name/email or signature) in a separate
  access-controlled file, linked only by participant ID.
- Never paste a CV, full email body, auth token, or secret into notes. Record
  what happened in the interface and any redacted error text needed to
  reproduce it.
- Record observations as they occur. Do not reconstruct timings from memory or
  infer feedback that was not given.
- Only mark an application as **Applied** if the tester actually submitted it
  on the employer's site. Otherwise record it as not submitted.
- Do not use the 14-day follow-up or repeat-use result until the follow-up
  period has actually passed.
- Treat quotes as optional. Use them only when the tester agreed to anonymous
  quoting, and remove anything identifying.

## Session flow at a glance

1. Read the consent script and record consent before starting.
2. Complete onboarding steps in the app, observing rather than taking over.
3. Time the paired task and record raw start/stop times in the timing sheet.
4. Capture feedback and errors in the feedback sheet immediately after the
   session.
5. Ask the post-export question and record whether the tester consents to a
   14-day follow-up or wants the account deleted.
6. Store files securely and update `docs/RELEASE_CHECKLIST.md` only with what
   was actually completed.
