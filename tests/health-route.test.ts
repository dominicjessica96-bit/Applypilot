import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  databaseFails: false,
  storageFails: false,
  storageCalls: 0,
  databaseCalls: 0,
}));

vi.mock("next/server", () => ({
  connection: vi.fn(async () => {}),
}));

vi.mock("@/lib/db", () => ({
  db: {
    execute: vi.fn(async () => {
      state.databaseCalls += 1;
      if (state.databaseFails) throw new Error("database unavailable");
      return [{ "?column?": 1 }];
    }),
  },
}));

vi.mock("@/lib/storage/blob", () => ({
  checkStorageHealth: vi.fn(async () => {
    state.storageCalls += 1;
    if (state.storageFails) throw new Error("storage unavailable");
  }),
}));

import { GET } from "@/app/api/health/route";

beforeEach(() => {
  state.databaseFails = false;
  state.storageFails = false;
  state.storageCalls = 0;
  state.databaseCalls = 0;
});

describe("GET /api/health", () => {
  it("returns ok when database and storage are reachable", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      ok: true,
      service: "applypilot",
      checks: { database: "ok", storage: "ok" },
    });
    expect(state.databaseCalls).toBe(1);
    expect(state.storageCalls).toBe(1);
  });

  it("returns 503 without exposing error details when a dependency fails", async () => {
    state.databaseFails = true;
    state.storageFails = true;

    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({
      ok: false,
      service: "applypilot",
      checks: { database: "error", storage: "error" },
    });
    expect(JSON.stringify(body)).not.toMatch(/unavailable|secret|token/i);
  });
});
