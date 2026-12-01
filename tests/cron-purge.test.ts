import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { GET } from "@/app/api/cron/purge/route";

import { setupTestDatabase } from "./helpers/db";

const originalSecret = process.env.CRON_SECRET;

beforeEach(async () => {
  await setupTestDatabase();
  delete process.env.CRON_SECRET;
});

afterEach(() => {
  if (originalSecret === undefined) {
    delete process.env.CRON_SECRET;
  } else {
    process.env.CRON_SECRET = originalSecret;
  }
});

function request(authorization?: string): Request {
  return new Request("http://localhost/api/cron/purge", {
    headers: authorization ? { authorization } : {},
  });
}

describe("cron purge route", () => {
  it("stays closed when no secret is configured", async () => {
    const response = await GET(request("Bearer anything"));

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "unauthorized" });
  });

  it("rejects the wrong bearer token", async () => {
    process.env.CRON_SECRET = "a-sufficiently-long-cron-secret";

    const response = await GET(request("Bearer not-the-secret"));

    expect(response.status).toBe(401);
  });

  it("runs the purge with the right bearer token", async () => {
    process.env.CRON_SECRET = "a-sufficiently-long-cron-secret";

    const response = await GET(
      request("Bearer a-sufficiently-long-cron-secret"),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ purged: 0, failed: 0 });
  });
});
