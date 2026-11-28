import type { Metadata } from "next";

import { RequestResetForm } from "./request-reset-form";

export const metadata: Metadata = {
  title: "Reset your password",
  description: "Request an ApplyPilot password reset link.",
};

export default function ResetPage() {
  return (
    <div>
      <div className="mb-6">
        <p className="text-micro text-accent-700 tracking-[0.14em] uppercase">
          Account recovery
        </p>
        <h1 className="text-h1 text-heading mt-2">Reset your password</h1>
        <p className="text-muted mt-2 text-sm leading-6">
          Enter your email and we will send a link. For your safety, we do not
          say whether an account exists.
        </p>
      </div>

      <div className="border-line bg-surface rounded-lg border p-5 shadow-sm sm:p-6">
        <RequestResetForm />
      </div>
    </div>
  );
}
