import { describe, expect, it } from "vitest";

import { safeExternalUrl } from "@/lib/security/url";

describe("safeExternalUrl", () => {
  it("allows absolute http and https links", () => {
    expect(safeExternalUrl("https://example.com/jobs/1")).toBe(
      "https://example.com/jobs/1",
    );
    expect(safeExternalUrl("http://example.com/jobs/1?ref=a")).toBe(
      "http://example.com/jobs/1?ref=a",
    );
  });

  it("rejects script, data, file, and protocol-relative URLs", () => {
    expect(safeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(safeExternalUrl("JavaScript:alert(1)")).toBeNull();
    expect(
      safeExternalUrl("data:text/html,<script>alert(1)</script>"),
    ).toBeNull();
    expect(safeExternalUrl("file:///etc/passwd")).toBeNull();
    expect(safeExternalUrl("//example.com/jobs/1")).toBeNull();
    expect(safeExternalUrl("/jobs/1")).toBeNull();
    expect(safeExternalUrl("vbscript:msgbox(1)")).toBeNull();
  });

  it("rejects URLs with embedded credentials and empty input", () => {
    expect(safeExternalUrl("https://user:pass@example.com/jobs/1")).toBeNull();
    expect(safeExternalUrl("https://user@example.com/jobs/1")).toBeNull();
    expect(safeExternalUrl("   ")).toBeNull();
    expect(safeExternalUrl(null)).toBeNull();
    expect(safeExternalUrl(undefined)).toBeNull();
  });
});
