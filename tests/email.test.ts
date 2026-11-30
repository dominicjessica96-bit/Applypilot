import { describe, expect, it } from "vitest";

import { parseAddress } from "@/lib/email/send";

describe("email sender parsing", () => {
  it("reads a display name and address", () => {
    expect(parseAddress("ApplyPilot <no-reply@example.com>")).toEqual({
      name: "ApplyPilot",
      email: "no-reply@example.com",
    });
  });

  it("accepts a bare address", () => {
    expect(parseAddress("me@example.com")).toEqual({
      name: "ApplyPilot",
      email: "me@example.com",
    });
  });

  it("keeps spaces in the display name", () => {
    expect(parseAddress("Chiamaka Dominic <chiamaka@example.com>")).toEqual({
      name: "Chiamaka Dominic",
      email: "chiamaka@example.com",
    });
  });
});
