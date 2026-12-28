import { sendEmail } from "./send";
import {
  AccountDeletedEmail,
  PasswordResetEmail,
  VerificationEmail,
} from "./templates";

export async function sendVerificationEmail(input: {
  to: string;
  name: string;
  url: string;
}) {
  return sendEmail({
    to: input.to,
    subject: "Verify your ApplyPilot email",
    react: <VerificationEmail name={input.name} url={input.url} />,
    devUrl: input.url,
  });
}

export async function sendPasswordResetEmail(input: {
  to: string;
  name: string;
  url: string;
}) {
  return sendEmail({
    to: input.to,
    subject: "Reset your ApplyPilot password",
    react: <PasswordResetEmail name={input.name} url={input.url} />,
    devUrl: input.url,
  });
}

export async function sendAccountDeletedEmail(input: {
  to: string;
  name: string;
}) {
  return sendEmail({
    to: input.to,
    subject: "Your ApplyPilot workspace was deleted",
    react: <AccountDeletedEmail name={input.name} />,
  });
}
