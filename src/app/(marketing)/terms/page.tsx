import type { Metadata } from "next";

import {
  LegalList,
  LegalPage,
  LegalSection,
} from "@/components/marketing/legal-page";

export const metadata: Metadata = {
  title: "Terms of use",
  description:
    "The rules for using ApplyPilot, including account security, acceptable use, and AI limitations.",
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of use"
      updated="28 November 2026"
      summary="ApplyPilot helps you prepare job applications from facts you verify. It does not apply for jobs for you, does not guarantee interviews, and must not be used to misrepresent your experience."
    >
      <LegalSection id="agreement" title="1. Agreement">
        <p>
          By creating an account or using ApplyPilot, you agree to these terms
          and the privacy notice. If you do not agree, do not use the service.
          The operator of this deployment is the contracting party.
        </p>
      </LegalSection>

      <LegalSection id="eligibility" title="2. Eligibility and accounts">
        <LegalList
          items={[
            "You must be at least 18 years old.",
            "Give accurate account information and keep your password secure.",
            "You are responsible for activity under your account.",
            "One person per account. Do not share credentials.",
            "Tell us promptly if you suspect unauthorised access.",
          ]}
        />
      </LegalSection>

      <LegalSection id="acceptable-use" title="3. Acceptable use">
        <p>You agree not to:</p>
        <LegalList
          items={[
            "Upload content you do not have the right to use, or another person’s CV without their permission.",
            "Misrepresent your experience, qualifications, or work authorization.",
            "Use the service to harass, discriminate, or break the law.",
            "Attempt to access another account, bypass rate limits, scrape the service, or probe its security.",
            "Upload malware, or use the service to send spam.",
            "Resell or rebrand the service without written permission.",
          ]}
        />
        <p>
          We may suspend or close an account that breaks these rules, and we may
          report serious abuse to the relevant authorities.
        </p>
      </LegalSection>

      <LegalSection id="ai-limits" title="4. AI limitations">
        <p>
          AI output can be wrong, incomplete, or out of date. We design the
          product to show uncertainty and sources, but you remain responsible
          for every claim in an application. Review all drafts before you submit
          them.
        </p>
        <p>
          We do not guarantee that a job listing is accurate, still open, or
          lawful. Listings belong to third parties. We do not guarantee
          interviews, offers, or any particular outcome.
        </p>
      </LegalSection>

      <LegalSection id="no-submission" title="5. We do not submit applications">
        <p>
          ApplyPilot prepares materials. You review and submit them yourself on
          the employer’s or recruiter’s site. You are responsible for the
          accuracy of what you send and for complying with each employer’s
          process.
        </p>
      </LegalSection>

      <LegalSection id="your-content" title="6. Your content">
        <p>
          You keep ownership of your CV, profile facts, and application content.
          You give us permission to store, process, and display that content
          only to provide the service to you. We do not use it to train models
          and we do not sell it.
        </p>
        <p>
          You are responsible for having the right to upload the content you
          provide.
        </p>
      </LegalSection>

      <LegalSection id="our-content" title="7. Our content">
        <p>
          The service, its design, and its software are owned by the operator or
          its licensors. These terms do not give you ownership of them. You may
          not copy, modify, or distribute them except as allowed by law.
        </p>
      </LegalSection>

      <LegalSection id="fees" title="8. Fees">
        <p>
          The pilot is free to use. If we introduce paid features, we will show
          the price and terms before you are charged, and you can choose not to
          continue.
        </p>
      </LegalSection>

      <LegalSection id="termination" title="9. Suspension and deletion">
        <p>
          You can delete your account from settings at any time. We may suspend
          or end access if you break these terms, if required by law, or if we
          discontinue the pilot. Where reasonable, we will give notice and a
          chance to export your data.
        </p>
      </LegalSection>

      <LegalSection id="disclaimer" title="10. Disclaimers">
        <p>
          The service is provided “as is” and “as available”. To the extent
          allowed by law, we disclaim implied warranties of merchantability,
          fitness for a particular purpose, and non-infringement. We do not
          warrant uninterrupted or error-free operation.
        </p>
        <p>
          Nothing in these terms limits rights you have under Nigerian consumer
          law that cannot be excluded.
        </p>
      </LegalSection>

      <LegalSection id="liability" title="11. Limitation of liability">
        <p>
          To the extent allowed by law, we are not liable for indirect,
          incidental, special, or consequential losses, or for lost
          opportunities, lost profits, or decisions an employer makes. Our total
          liability for claims relating to the service is limited to the amount
          you paid us in the 12 months before the claim, or ₦50,000 if you paid
          nothing.
        </p>
      </LegalSection>

      <LegalSection id="law" title="12. Governing law">
        <p>
          These terms are governed by the laws of the Federal Republic of
          Nigeria. The courts of Nigeria have jurisdiction, unless mandatory
          consumer law gives you another forum.
        </p>
      </LegalSection>

      <LegalSection id="changes" title="13. Changes">
        <p>
          We may update these terms. We will show the new date at the top and
          announce material changes in the app or by email. Continuing to use
          the service after a change means you accept the updated terms.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
