import { render } from "@react-email/render";
import type { ReactElement } from "react";

import { Resend } from "resend";

import { env } from "@/lib/env";

type SendEmailInput = {
  to: string;
  subject: string;
  react: ReactElement;
  /** Development-only link so a beginner can continue without a provider. */
  devUrl?: string;
};

export type SendEmailResult = {
  delivered: boolean;
  provider: EmailProvider;
};

export type EmailProvider = "resend" | "brevo" | "console";

const RESEND_SHARED_SENDER = "onboarding@resend.dev";
const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";

/**
 * Brevo is the default because it lets a beginner verify a single sender
 * address (no domain, no DNS). Resend takes over automatically if a key is
 * added later — it needs a verified domain to reach anyone but the owner.
 */
export function emailProvider(): EmailProvider {
  if (env.RESEND_API_KEY) return "resend";
  if (env.BREVO_API_KEY) return "brevo";
  return "console";
}

/** `ApplyPilot <no-reply@example.com>` or a bare address. */
export function parseAddress(value: string): { name: string; email: string } {
  const match = value.match(/^\s*(.*?)\s*<([^>]+)>\s*$/);

  if (match) {
    return { name: match[1] || "ApplyPilot", email: match[2].trim() };
  }

  return { name: "ApplyPilot", email: value.trim() };
}

export async function sendEmail({
  to,
  subject,
  react,
  devUrl,
}: SendEmailInput): Promise<SendEmailResult> {
  const provider = emailProvider();

  if (provider === "console") {
    if (env.isProduction) {
      throw new Error(
        "Email is not configured. Add BREVO_API_KEY (or RESEND_API_KEY) and EMAIL_FROM in production.",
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

    return { delivered: false, provider };
  }

  if (provider === "resend") {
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

    return { delivered: true, provider };
  }

  if (env.EMAIL_FROM.includes(RESEND_SHARED_SENDER)) {
    throw new Error(
      "EMAIL_FROM must be the sender address you verified in Brevo, for example: ApplyPilot <you@gmail.com>",
    );
  }

  const sender = parseAddress(env.EMAIL_FROM);
  const html = await render(react);

  const response = await fetch(BREVO_ENDPOINT, {
    method: "POST",
    headers: {
      "api-key": env.BREVO_API_KEY!,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender,
      to: [{ email: to }],
      subject,
      htmlContent: html,
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `Email delivery failed (${response.status})${detail ? `: ${detail.slice(0, 300)}` : ""}`,
    );
  }

  return { delivered: true, provider };
}
