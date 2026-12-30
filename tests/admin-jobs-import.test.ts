import { beforeEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.ADMIN_EMAILS = "admin@example.test";
  process.env.ADMIN_SECRET = "admin-secret-for-tests-1234";
});

const sessionMock = vi.hoisted(() => ({
  current: null as null | {
    user: { id: string; email: string; name: string };
    session: { id: string };
  },
}));

const revalidateTag = vi.hoisted(() => vi.fn());

vi.mock("@/lib/session", () => ({
  getSession: async () => sessionMock.current,
}));

vi.mock("next/cache", () => ({ revalidateTag }));

import { POST } from "@/app/api/admin/jobs/import/route";
import { jobs } from "@/lib/db/schema";
import { importJobCsv } from "@/lib/jobs/import";

import { createUser, db, setupTestDatabase } from "./helpers/db";

const ADMIN_ID = "admin-user";
const ADMIN_EMAIL = "admin@example.test";
const SECRET = "admin-secret-for-tests-1234";

const CSV = [
  "title,company,source_url,location,work_mode,posted_at,expires_at",
  '"Frontend Engineer","Acme","https://example.test/jobs/1","Remote - Nigeria","remote","2026-12-20","2027-01-20"',
  '"Backend Engineer","Beta","https://example.test/jobs/2","Lagos","hybrid","2026-12-21","2027-01-21"',
].join("\n");

const BAD_CSV = [
  "title,company,source_url",
  '"Valid Role","Acme","https://example.test/jobs/valid"',
  '"Broken Role","Acme","not-a-url"',
].join("\n");

function importRequest(
  csv: string,
  options: { dryRun?: boolean; authorization?: string } = {},
): Request {
  const form = new FormData();
  form.append("file", new File([csv], "jobs.csv", { type: "text/csv" }));
  if (options.dryRun) form.append("dryRun", "true");

  return new Request("http://localhost/api/admin/jobs/import", {
    method: "POST",
    body: form,
    headers: options.authorization
      ? { authorization: options.authorization }
      : undefined,
  });
}

beforeEach(async () => {
  vi.clearAllMocks();
  sessionMock.current = null;
  await setupTestDatabase();
  await createUser(ADMIN_ID, ADMIN_EMAIL);
});

describe("job CSV import helper", () => {
  it("returns a dry-run summary without writing jobs", async () => {
    const summary = await importJobCsv(CSV, { dryRun: true });

    expect(summary).toMatchObject({
      dryRun: true,
      validRows: 2,
      uniqueRows: 2,
      duplicates: 0,
      created: 0,
      updated: 0,
      errors: [],
    });
    expect(summary.preview).toHaveLength(2);
    expect(summary.preview[0].sourceUrl).toBe("https://example.test/jobs/1");

    const rows = await db.select().from(jobs);
    expect(rows).toHaveLength(0);
  });

  it("imports rows idempotently and skips duplicates inside the file", async () => {
    const csvWithDuplicate = `${CSV}\n"Frontend Engineer","Acme","https://example.test/jobs/1","Remote - Nigeria","remote","2026-12-20","2027-01-20"`;

    const first = await importJobCsv(csvWithDuplicate);

    expect(first).toMatchObject({
      dryRun: false,
      validRows: 3,
      uniqueRows: 2,
      duplicates: 1,
      created: 2,
      updated: 0,
      errors: [],
    });

    const rows = await db.select().from(jobs);
    expect(rows).toHaveLength(2);

    const second = await importJobCsv(CSV);

    expect(second.created).toBe(0);
    expect(second.updated).toBe(2);
    expect(await db.select().from(jobs)).toHaveLength(2);
  });

  it("rejects the whole file when any row is invalid", async () => {
    const summary = await importJobCsv(BAD_CSV);

    expect(summary.created).toBe(0);
    expect(summary.updated).toBe(0);
    expect(summary.errors).toHaveLength(1);
    expect(summary.errors[0].line).toBe(3);
    expect(await db.select().from(jobs)).toHaveLength(0);
  });
});

describe("POST /api/admin/jobs/import", () => {
  it("rejects unauthenticated callers with 401", async () => {
    const response = await POST(importRequest(CSV));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "unauthorized" });
  });

  it("allows an admin session to preview without importing", async () => {
    sessionMock.current = {
      user: { id: ADMIN_ID, email: ADMIN_EMAIL, name: "Admin" },
      session: { id: "session-1" },
    };

    const response = await POST(importRequest(CSV, { dryRun: true }));
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.ok).toBe(true);
    expect(body.summary.dryRun).toBe(true);
    expect(body.summary.uniqueRows).toBe(2);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(await db.select().from(jobs)).toHaveLength(0);
  });

  it("allows the bearer secret to import and revalidates the catalog", async () => {
    const response = await POST(
      importRequest(CSV, { authorization: `Bearer ${SECRET}` }),
    );
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.summary.created).toBe(2);
    expect(revalidateTag).toHaveBeenCalledWith("jobs", "max");
    expect(await db.select().from(jobs)).toHaveLength(2);
  });

  it("returns validation errors without importing a bad file", async () => {
    sessionMock.current = {
      user: { id: ADMIN_ID, email: ADMIN_EMAIL, name: "Admin" },
      session: { id: "session-1" },
    };

    const response = await POST(importRequest(BAD_CSV));
    const body = await response.json();

    expect(response.status).toBe(422);
    expect(body.error).toBe("csv_errors");
    expect(body.message).toContain("Line 3");
    expect(revalidateTag).not.toHaveBeenCalled();
    expect(await db.select().from(jobs)).toHaveLength(0);
  });
});
