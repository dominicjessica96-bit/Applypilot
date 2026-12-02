import { describe, expect, it } from "vitest";

import { safeInternalPath } from "@/lib/security/redirect";

describe("safeInternalPath", () => {
  it("keeps a normal in-app path", () => {
    expect(safeInternalPath("/profile?tab=facts")).toBe("/profile?tab=facts");
  });

  it("falls back when no path was given", () => {
    expect(safeInternalPath(undefined)).toBe("/dashboard");
    expect(safeInternalPath("")).toBe("/dashboard");
  });

  it("refuses absolute URLs", () => {
    expect(safeInternalPath("https://example.com/steal")).toBe("/dashboard");
  });

  it("refuses protocol-relative URLs", () => {
    expect(safeInternalPath("//example.com/steal")).toBe("/dashboard");
  });

  it("refuses backslash tricks", () => {
    expect(safeInternalPath("/\\example.com")).toBe("/dashboard");
    expect(safeInternalPath("\\\\example.com")).toBe("/dashboard");
  });

  it("allows a custom fallback", () => {
    expect(safeInternalPath("https://example.com", "/")).toBe("/");
  });
});
