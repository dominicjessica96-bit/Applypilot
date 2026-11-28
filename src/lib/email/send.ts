import type { ReactElement } from "react";

import { Resend } from "resend";

import { env, isEmailConfigured } from "@/lib/env";

type SendEmailInput = {
  to: string;
  subject: string;
  react: ReactElement;
  /** Development-only link so a beginner can continue without a provider. */
  devUrl?: string;
};

export type SendEmailResult = {
  delivered: boolean;
  provider: "resend" | "console";
};

export async function sendEmail({
  to,
  subject,
  react,
  devUrl,
}: SendEmailInput): Promise<SendEmailResult> {
  if (!isEmailConfigured) {
    if (env.isProduction) {
      throw new Error(
        "Email is not configured. Set RESEND_API_KEY and EMAIL_FROM in production.",
      );
    }

    const lines = [
      "",
      "────────────────────────────────────────────────────────────",
      " ApplyPilot · development email (nothing was sent)",
      ` To:      ${to}`,
      ` Subject: ${subject}`,
    ];

    if (devUrl) {
      lines.push(` Link:    ${devUrl}`);
    }

    lines.push(
      "────────────────────────────────────────────────────────────",
      "",
    );

    console.info(lines.join("\n"));

    return { delivered: false, provider: "console" };
  }

  const resend = new Resend(env.RESEND_API_KEY);

  const { error } = await resend.emails.send({
    from: env.EMAIL_FROM,
    to,
    subject,
    react,
  });

  if (error) {
    throw new Error(`Email delivery failed: ${error.message}`);
  }

  return { delivered: true, provider: "resend" };
}
