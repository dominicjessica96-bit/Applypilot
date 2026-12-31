# Consent and onboarding script

**Pilot URL:** https://applypilott.netlify.app  
**Privacy notice:** https://applypilott.netlify.app/privacy  
**Terms:** https://applypilott.netlify.app/terms

> **Template only.** Complete this with the participant present, before any
> session data is collected. Keep the completed consent record in an
> access-controlled location outside the repository. Do not commit names,
> emails, signatures, CVs, or session notes.

## 1. Facilitator preparation

- [ ] Confirm the tester is 18 or older.
- [ ] Confirm the pilot preconditions in `README.md` are done.
- [ ] Open the app and privacy notice in a clean browser profile; do not use
      an operator or test account for the tester.
- [ ] Prepare a participant ID: `P___`.
- [ ] Decide what observation you are asking consent for (notes, audio, screen
      share/recording).
- [ ] Have a stopwatch and the timing sheet ready if this session includes the
      paired timing task.
- [ ] Ask the tester to use a real CV they are comfortable uploading, or a
      redacted version with only the information needed for the test. Tell
      them not to upload National Identification Number, bank details, or
      government documents.
- [ ] Tell the tester not to reveal passwords, verification links, password
      reset links, or payment details. If screen sharing, pause sharing while
      entering credentials or opening email.

## 2. Consent script (read aloud or adapt without changing the meaning)

> “Thanks for helping test ApplyPilot today. I’m [facilitator name], and I’ll
> guide the session. You’re trying an early pilot of a tool that helps people
> find jobs and prepare application documents from facts they verify. It does
> not apply for jobs for you and does not guarantee interviews or offers. Some
> parts may be rough or break — that is useful for us to learn.
>
> We’ll ask you to [expected task and expected duration: _____ minutes]. You
> can skip any step, take a break, or stop at any time.
>
> ApplyPilot collects your account details, profile, CV files, preferences,
> application activity, and security/audit records. When you ask it to read a
> CV, check fit, or generate a document, the minimum text needed is sent to a
> configured AI provider. Your CV and application content are not used to
> train models. The privacy notice at [show URL] explains how data is used,
> who processes it (including hosting, database, file storage, email, and AI
> providers), retention, and your rights. Please read it, and the terms, before
> creating your account. Do not upload government ID, bank details, or
> documents you do not have the right to use.
>
> I’ll take written notes using a participant ID, not your name. [If
> applicable: With your permission, I’d also like to record audio/screen. You
> can say no to recording and still take part; I’ll only take notes. You can
> ask me to stop recording at any time.]
>
> Taking part is voluntary. You can decline or withdraw at any time without
> giving a reason. If you withdraw, I’ll stop using your session data for
> feedback, and you can ask us to delete your account. You can download a copy
> of your account data or delete your account in Settings, or contact
> privacy@applypilot.app. Deleting your account revokes access immediately,
> removes active data within 24 hours, and removes it from backups within 30
> days; audit records kept after deletion are not linked to your account and
> are kept for up to 12 months.
>
> Do you have any questions before we begin? Do you agree to take part?”

If the tester says no to any optional item, record that and continue only with
what they agreed to. If they do not agree to notes at all, do not record
session observations; you may still record their anonymised account-deletion
outcome only if that was separately agreed.

## 3. Consent record

Keep this section in a separate access-controlled consent log. Use the
participant ID on all other sheets.

| Field                                                       | Record                                                   |
| ----------------------------------------------------------- | -------------------------------------------------------- |
| Participant ID                                              | `P___`                                                   |
| Participant name                                            | ______________________                                   |
| Participant email                                           | ______________________                                   |
| Date and time                                               | ______________________                                   |
| Facilitator                                                 | ______________________                                   |
| Build / commit tested                                       | ______________________                                   |
| Host URL                                                    | `https://applypilott.netlify.app`                        |
| Age 18+ confirmed                                           | Yes / No                                                 |
| Privacy notice and terms shown                              | Yes / No                                                 |
| Privacy notice/terms questions answered                     | Yes / No / None asked                                    |
| Consent to take part                                        | Yes / No                                                 |
| Consent to written notes with participant ID                | Yes / No                                                 |
| Consent to audio recording                                  | Yes / No / Not requested                                 |
| Consent to screen share / screen recording                  | Yes / No / Not requested                                 |
| Consent to anonymous quotes in internal feedback / Demo Day | Yes / No                                                 |
| Consent to 14-day follow-up contact                         | Yes / No                                                 |
| Account preference after session                            | Keep for follow-up / Delete after session / Decide later |
| Withdrawal and deletion explained                           | Yes / No                                                 |
| Participant signature or typed confirmation                 | ______________________                                   |
| Facilitator signature                                       | ______________________                                   |

**Notes on withdrawal or questions:**

- Note 1: ____________________________________________________________
- Note 2: ____________________________________________________________

## 4. Onboarding script and walkthrough

Use neutral prompts. Do not operate the app for the tester unless they are
blocked and explicitly ask for help; record any help given on the feedback
sheet.

### Step 0 — Session setup

- [ ] Start the timer/recording only after consent is recorded.
- [ ] Confirm the tester is using their own browser session and has access to
      their email inbox.
- [ ] Say: “Please think aloud if you’re comfortable. I’m interested in what
      you expect and where you get stuck. I won’t take over unless you ask.”

### Step 1 — Create account, verify email, sign in

- [ ] Ask the tester to open https://applypilott.netlify.app and choose
      **Create account** or go to **Sign up**.
- [ ] They enter full name, email, and a password of at least 8 characters.
- [ ] They read the privacy notice and terms linked on the sign-up form and
      tick the consent checkbox themselves. Do not tick it for them.
- [ ] Record whether the verification email arrives in the inbox, how long it
      takes, and whether it lands in spam/junk. Do not copy the verification
      link into notes.
- [ ] Tester opens the emailed link, verifies the email address, then signs in
      at **Sign in**.
- [ ] If the link expires, tester can use **request a new verification link**
      on `/verify`.

### Step 2 — Profile and CV

- [ ] Tester opens **Profile**.
- [ ] Tester uploads a PDF or DOCX up to 10 MB and selects **Upload and read
      CV**. Scanned image PDFs are not expected to work; text-based PDFs work
      best.
- [ ] Tester reviews **Career profile facts**, edits anything wrong, adds or
      removes entries if needed, then selects **Verify profile**.
- [ ] Explain the app rule in plain language: applications can only be
      grounded in a verified snapshot. Editing facts later sets the profile
      back to draft until verified again.
- [ ] Tester checks **Contact and links** and saves profile changes if needed.

### Step 3 — Job preferences

- [ ] Tester opens **Job preferences** (`/preferences`).
- [ ] Tester fills job titles, locations, work modes, experience range, work
      authorization, and optional excluded companies.
- [ ] Tester selects **Save preferences**.
- [ ] Note that work authorization is used to flag roles the tester is not
      eligible for; it does not silently hide jobs.

### Step 4 — Browse jobs and review fit

- [ ] Tester opens **Jobs**.
- [ ] Tester browses the catalog, checks the source/provenance shown on a card,
      and opens a real job they are interested in.
- [ ] On the job page, tester reads the role preview and the **Requirements
      breakdown** / **Fit summary** (supported, partial, not evidenced, not
      eligible).
- [ ] Tester may select **Open original posting** to confirm the vacancy is
      real and still open.
- [ ] If any external link fails or a fit link returns an error, record the
      exact step and visible message; do not retry silently.

### Step 5 — Save the job and open the workspace

- [ ] Tester selects **Save job**. The role is added under **Applications**
      with status **Saved**; nothing is sent anywhere.
- [ ] Tester opens **Applications** and selects the saved role to reach the
      **Generation workspace**.
- [ ] Confirm the page shows the application tracker, the target job, and the
      verified evidence.

### Step 6 — Generate, review, and edit documents

- [ ] Tester selects **Generate resume**; wait for completion or error.
- [ ] Tester reads the grounding banner (for example **All claims verified**,
      blocking claims cannot be verified, or suggestions) and clicks a claim to
      view its evidence.
- [ ] Tester selects **Cover letter** and **Generate cover letter**.
- [ ] If a claim is wrong or unsupported, tester uses **Edit** to change it or
      remove it, saves, and checks whether export is allowed.
- [ ] Record whether **Regenerate** is used, the number of attempts observed,
      and any grounding issue shown. Do not paste full draft text into notes.

### Step 7 — Export and apply on the employer site

- [ ] Tester selects **DOCX**, **PDF**, or **Copy** / text export when the
      document is not blocked.
- [ ] Tester opens both exported files in a real viewer and checks they open,
      are readable, and contain the expected content.
- [ ] Tester selects **Open original posting** and reads the employer’s
      instructions.
- [ ] Only if the tester chooses to submit a real application: they submit on
      the employer’s site themselves. ApplyPilot never submits for them.
- [ ] Only after actually submitting, tester returns to the workspace, selects
      **Mark as applied**, and confirms **Confirm — I applied**. If the tester
      does not submit, leave the status as **Ready** and record “not
      submitted”.

### Step 8 — Account export and optional deletion

- [ ] Tester opens **Settings** and selects **Download my data (JSON)** if they
      are willing to test it. Confirm the file downloads and opens; do not put
      its contents in notes.
- [ ] Explain deletion is optional and not required to finish the session.
      If the tester wants follow-up, ask them not to delete yet.
- [ ] If the tester wants deletion, they open **Delete account**, follow the
      confirmation, and understand access is revoked immediately and permanent
      removal is scheduled. Record their choice, but do not perform the
      deletion for them.
- [ ] If deletion is exercised in this session, record it as a separate
      deletion check and do not reuse that account for repeat-use follow-up.

### Step 9 — Wrap-up

- [ ] Ask the post-export question from the feedback sheet: “After reviewing
      the exported documents and making any edits you wanted, would you submit
      this application?”
- [ ] Ask for open feedback and any confusing or unsafe moments.
- [ ] Confirm follow-up consent and account preference.
- [ ] Thank the tester and remind them they can contact
      privacy@applypilot.app to withdraw consent, ask questions, or request
      deletion.

## 5. Facilitator closing notes

| Item                                  | Record                                      |
| ------------------------------------- | ------------------------------------------- |
| Session ended at                      | ______________________                      |
| Tester chose account preference       | Keep for follow-up / Deleted / Decide later |
| Recording stopped and stored securely | Yes / No / No recording                     |
| Feedback sheet completed              | Yes / No                                    |
| Timing sheet completed (if timed)     | Yes / No / Not timed                        |
| Follow-up date (if consented)         | ______________________                      |
| Immediate blocker observed            | Yes / No — describe on feedback sheet       |
| Facilitator name and date             | ______________________                      |
