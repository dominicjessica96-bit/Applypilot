import type { Metadata } from "next";

import {
  LegalList,
  LegalPage,
  LegalSection,
} from "@/components/marketing/legal-page";

export const metadata: Metadata = {
  title: "Privacy notice",
  description:
    "What ApplyPilot collects, why, where it is stored, and how to exercise your rights.",
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy notice"
      updated="28 December 2026"
      summary="ApplyPilot is a private workspace for job applications. We collect only what we need to prepare applications from facts you verify. We do not sell your data, we do not train models on your CV, and you can delete your account at any time."
    >
      <LegalSection id="who-we-are" title="Who we are">
        <p>
          ApplyPilot (“we”, “us”) provides a job discovery and application
          preparation service. For the pilot, the operator of this deployment is
          the data controller. Contact us at{" "}
          <a
            href="mailto:privacy@applypilot.app"
            className="text-accent-700 font-medium underline-offset-4 hover:underline"
          >
            privacy@applypilot.app
          </a>
          .
        </p>
        <p>
          This notice describes how we handle personal data under the Nigeria
          Data Protection Act 2023 (NDPA) and, where it applies, the UK/EU GDPR.
        </p>
      </LegalSection>

      <LegalSection id="what-we-collect" title="What we collect">
        <LegalList
          items={[
            "Account data: your name, email address, password hash, verification status, and session records.",
            "Profile data: headline, location, phone number, links, and the facts you verify from your CV.",
            "CV files: the documents you upload, stored privately and linked to your account.",
            "Preferences: job titles, locations, work modes, experience range, work authorization, and excluded companies.",
            "Application data: jobs you save, drafts you prepare, statuses you set, and notes you add.",
            "Security and audit data: sign-in events, account changes, deletion requests, request identifiers, IP address, and browser user agent.",
          ]}
        />
        <p>
          We do not ask for your National Identification Number, bank details,
          or government documents. Do not upload them.
        </p>
      </LegalSection>

      <LegalSection id="why" title="Why we use it">
        <LegalList
          items={[
            "To create and secure your account, verify your email, and reset your password.",
            "To extract facts from your CV so you can review and verify them.",
            "To match jobs against your verified facts and preferences.",
            "To prepare application drafts that cite your verified facts.",
            "To keep an audit trail of security-relevant actions and to prevent abuse.",
            "To respond to support requests and meet legal obligations.",
          ]}
        />
        <p>
          We rely on your consent for optional processing, on the performance of
          our agreement with you for the core service, and on our legitimate
          interests in security and fraud prevention. You can withdraw consent
          at any time; this does not affect processing already carried out.
        </p>
      </LegalSection>

      <LegalSection id="ai" title="AI processing">
        <p>
          When you ask us to extract facts, match a job, or prepare a draft, we
          send the minimum text needed to a configured model provider. We do not
          send your password, session token, or payment details. We do not use
          your CV or application content to train models.
        </p>
        <p>
          Model output is treated as a proposal, not a fact. Extracted facts
          must be verified by you. Drafts show their sources and are never
          submitted automatically. If a provider fails, we fall back or stop
          without charging you for the failed attempt.
        </p>
      </LegalSection>

      <LegalSection
        id="storage"
        title="Where data is stored and who processes it"
      >
        <p>We use service providers that process data on our instructions:</p>
        <LegalList
          items={[
            "Vercel or Netlify — application hosting and request logs, depending on which deployment you use.",
            "Neon — managed PostgreSQL database.",
            "Vercel Blob, Netlify Blobs, or Cloudflare R2 — private file storage for CVs and generated exports, depending on configuration, accessed through short-lived signed links or authenticated download routes.",
            "Brevo or Resend — transactional email for verification, password resets, and deletion confirmations, depending on which provider is configured.",
            "Anthropic or OpenAI — model providers for fact extraction, matching, and drafting, when AI features are enabled. Requests are sent to the configured primary provider, with the other used only as a fallback.",
          ]}
        />
        <p>
          Some providers process data outside Nigeria. Where required, we use
          appropriate safeguards such as standard contractual clauses. Database
          and storage regions are chosen close to the pilot’s users where
          possible.
        </p>
      </LegalSection>

      <LegalSection id="security" title="Security">
        <p>
          Passwords are hashed, sessions use HTTP-only, same-site cookies that
          are marked secure in production, and every product query is scoped to
          the signed-in account. State-changing requests reject cross-origin
          callers, and security headers including a content security policy are
          sent on every response. Uploaded files are checked for type, size,
          page count, and archive bombs. CV files live in a private store and
          are reached only through short-lived signed links or authenticated
          download routes. Access to production systems is limited to the
          operator.
        </p>
        <p>
          No system is perfectly secure. If a breach affects your data, we will
          notify you and the relevant authority as required by law.
        </p>
      </LegalSection>

      <LegalSection id="retention" title="How long we keep it">
        <LegalList
          items={[
            "Account, profile, CV, preference, and application data: until you delete your account.",
            "After deletion: access is revoked immediately, active data is removed within 24 hours, a confirmation email is sent, and encrypted backups expire within 30 days.",
            "Audit and security logs: up to 12 months, then deleted or anonymised by the scheduled retention job. Audit rows kept after account deletion have no link to your account.",
            "Verification and password-reset tokens: removed when used, when they expire, or when the account is deleted.",
            "Email delivery records held by Brevo or Resend: according to their retention settings.",
          ]}
        />
      </LegalSection>

      <LegalSection id="rights" title="Your rights">
        <p>Under the NDPA you can ask us to:</p>
        <LegalList
          items={[
            "Confirm whether we hold your data and give you a copy.",
            "Correct inaccurate data.",
            "Delete your data, subject to legal retention duties.",
            "Restrict or object to certain processing.",
            "Provide your data in a portable format.",
            "Withdraw consent where processing relies on consent.",
          ]}
        />
        <p>
          Use the settings page to download a JSON copy of your data or delete
          your account, or email us for any other request. We respond within the
          period required by law. You can also complain to the Nigeria Data
          Protection Commission (NDPC).
        </p>
      </LegalSection>

      <LegalSection id="cookies" title="Cookies">
        <p>
          We use one essential session cookie to keep you signed in. We do not
          use advertising cookies or third-party analytics in the pilot.
          Clearing cookies signs you out.
        </p>
      </LegalSection>

      <LegalSection id="children" title="Children">
        <p>
          ApplyPilot is for people aged 18 and over. We do not knowingly collect
          data from children. If you believe a child has created an account,
          contact us and we will remove it.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="Changes to this notice">
        <p>
          We will update this page when our practices change and show the new
          date at the top. Material changes will be announced in the app or by
          email before they take effect.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
