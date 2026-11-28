import { describe, expect, it } from "vitest";

import {
  StorageKeyError,
  StorageNotConfiguredError,
  assertUserKey,
  buildUserKey,
  createDownloadUrl,
  createUploadUrl,
} from "@/lib/storage/blob";

describe("storage keys", () => {
  it("builds a key under the owner's prefix", () => {
    const key = buildUserKey("user-a", "My CV.pdf");

    expect(key.startsWith("users/user-a/")).toBe(true);
    expect(key.endsWith("-My-CV.pdf")).toBe(true);
    expect(() => assertUserKey("user-a", key)).not.toThrow();
  });

  it("strips traversal sequences from file names", () => {
    const key = buildUserKey("user-a", "../../etc/passwd");

    expect(key.startsWith("users/user-a/")).toBe(true);
    expect(key.includes("..")).toBe(false);
    expect(() => assertUserKey("user-a", key)).not.toThrow();
  });

  it("rejects a key that belongs to another user", () => {
    const otherKey = buildUserKey("user-b", "cv.pdf");

    expect(() => assertUserKey("user-a", otherKey)).toThrow(StorageKeyError);
  });

  it("rejects traversal, empty names, and backslashes", () => {
    expect(() =>
      assertUserKey("user-a", "users/user-a/../user-b/cv.pdf"),
    ).toThrow(StorageKeyError);
    expect(() => assertUserKey("user-a", "users/user-a/")).toThrow(
      StorageKeyError,
    );
    expect(() => assertUserKey("user-a", "users/user-a/sub\\cv.pdf")).toThrow(
      StorageKeyError,
    );
  });

  it("rejects an invalid account id", () => {
    expect(() => buildUserKey("", "cv.pdf")).toThrow(StorageKeyError);
    expect(() => buildUserKey("user/../b", "cv.pdf")).toThrow(StorageKeyError);
    expect(() => assertUserKey("../a", "users/../a/cv.pdf")).toThrow(
      StorageKeyError,
    );
  });

  it("checks ownership before touching storage configuration", async () => {
    const ownKey = buildUserKey("user-a", "cv.pdf");

    await expect(
      createUploadUrl({
        userId: "user-b",
        key: ownKey,
        contentType: "application/pdf",
      }),
    ).rejects.toBeInstanceOf(StorageKeyError);

    await expect(
      createDownloadUrl({ userId: "user-b", key: ownKey }),
    ).rejects.toBeInstanceOf(StorageKeyError);
  });

  it("fails clearly when storage is not configured", async () => {
    const ownKey = buildUserKey("user-a", "cv.pdf");

    await expect(
      createUploadUrl({
        userId: "user-a",
        key: ownKey,
        contentType: "application/pdf",
      }),
    ).rejects.toBeInstanceOf(StorageNotConfiguredError);

    await expect(
      createDownloadUrl({ userId: "user-a", key: ownKey }),
    ).rejects.toBeInstanceOf(StorageNotConfiguredError);
  });
});
