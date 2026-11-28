"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";

import { recordAuditEvent } from "@/lib/repositories/audit";
import { upsertPreferences } from "@/lib/repositories/preferences";
import { updateProfile } from "@/lib/repositories/profiles";
import { requestContextFrom } from "@/lib/security/request";
import { requireSession } from "@/lib/session";

import type { FormState } from "./form-state";

const optionalUrl = z
  .string()
  .trim()
  .max(300, "Use 300 characters or fewer.")
  .refine(
    (value) => value === "" || /^https?:\/\/\S+$/i.test(value),
    "Enter a full address starting with https://",
  );

const profileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(120, "Use 120 characters or fewer."),
  headline: z.string().trim().max(140, "Use 140 characters or fewer."),
  location: z.string().trim().max(120, "Use 120 characters or fewer."),
  phone: z
    .string()
    .trim()
    .max(40, "Use 40 characters or fewer.")
    .refine(
      (value) => value === "" || /^[+0-9()\-\s]{7,40}$/.test(value),
      "Use digits, spaces, and + ( ) - only.",
    ),
  linkedin: optionalUrl,
  portfolio: optionalUrl,
  github: optionalUrl,
});

export async function updateProfileAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const { user } = await requireSession();

  const parsed = profileSchema.safeParse({
    fullName: formData.get("fullName") ?? "",
    headline: formData.get("headline") ?? "",
    location: formData.get("location") ?? "",
    phone: formData.get("phone") ?? "",
    linkedin: formData.get("linkedin") ?? "",
    portfolio: formData.get("portfolio") ?? "",
    github: formData.get("github") ?? "",
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const { linkedin, portfolio, github, ...rest } = parsed.data;
  const links = Object.fromEntries(
    Object.entries({ linkedin, portfolio, github }).filter(
      ([, value]) => value !== "",
    ),
  );

  const updated = await updateProfile(user.id, {
    ...rest,
    links,
  });

  if (!updated) {
    return {
      status: "error",
      message: "Your profile could not be saved. Try again.",
    };
  }

  const context = requestContextFrom(await headers());

  await recordAuditEvent({
    userId: user.id,
    action: "profile.updated",
    recordType: "profile",
    recordId: user.id,
    requestId: context.requestId,
  });

  revalidatePath("/profile");
  revalidatePath("/dashboard");

  return { status: "success", message: "Profile saved." };
}

function splitList(value: FormDataEntryValue | null): string[] {
  if (typeof value !== "string") return [];

  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

const listField = z
  .array(
    z.string().min(1).max(80, "Each entry must be 80 characters or fewer."),
  )
  .max(20, "Use 20 entries or fewer.");

const preferencesSchema = z
  .object({
    titles: listField,
    locations: listField,
    workModes: z.array(z.enum(["remote", "hybrid", "onsite"])).max(3),
    minYears: z.number().int().min(0).max(60).nullable(),
    maxYears: z.number().int().min(0).max(60).nullable(),
    authorization: z
      .enum(["citizen", "permanent_resident", "work_visa", "needs_sponsorship"])
      .nullable(),
    excludedCompanies: listField,
  })
  .refine(
    (data) =>
      data.minYears === null ||
      data.maxYears === null ||
      data.maxYears >= data.minYears,
    {
      path: ["maxYears"],
      message: "The maximum cannot be lower than the minimum.",
    },
  );

function optionalYears(value: FormDataEntryValue | null): number | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

const authorizationValues = [
  "citizen",
  "permanent_resident",
  "work_visa",
  "needs_sponsorship",
] as const;

export async function updatePreferencesAction(
  _previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const { user } = await requireSession();

  const authorizationRaw = formData.get("authorization");

  const parsed = preferencesSchema.safeParse({
    titles: splitList(formData.get("titles")),
    locations: splitList(formData.get("locations")),
    workModes: formData
      .getAll("workModes")
      .filter((value): value is "remote" | "hybrid" | "onsite" =>
        ["remote", "hybrid", "onsite"].includes(String(value)),
      ),
    minYears: optionalYears(formData.get("minYears")),
    maxYears: optionalYears(formData.get("maxYears")),
    authorization:
      typeof authorizationRaw === "string" &&
      authorizationValues.includes(
        authorizationRaw as (typeof authorizationValues)[number],
      )
        ? (authorizationRaw as (typeof authorizationValues)[number])
        : null,
    excludedCompanies: splitList(formData.get("excludedCompanies")),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Check the highlighted fields.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  await upsertPreferences(user.id, parsed.data);

  const context = requestContextFrom(await headers());

  await recordAuditEvent({
    userId: user.id,
    action: "preferences.updated",
    recordType: "job_preferences",
    recordId: user.id,
    requestId: context.requestId,
  });

  revalidatePath("/preferences");
  revalidatePath("/dashboard");
  revalidatePath("/jobs");

  return { status: "success", message: "Preferences saved." };
}
