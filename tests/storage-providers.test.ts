import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PDF = "application/pdf";
const USER_A = "user-a";
const USER_B = "user-b";

const sessionMock = vi.hoisted(() => ({
  current: null as null | {
    user: { id: string; email: string; name: string };
    session: { id: string };
  },
}));

const netlify = vi.hoisted(() => {
  type Entry = { data: ArrayBuffer; metadata: Record<string, unknown> };
  const entries = new Map<string, Entry>();
  const store = {
    async set(
      key: string,
      data: ArrayBuffer | Uint8Array | Buffer,
      options: {
        metadata?: Record<string, unknown>;
        onlyIfNew?: boolean;
      } = {},
    ) {
      if (options.onlyIfNew && entries.has(key)) {
        return { modified: false };
      }

      const bytes =
        data instanceof ArrayBuffer
          ? new Uint8Array(data.slice(0))
          : Uint8Array.from(data);
      entries.set(key, {
        data: bytes.buffer as ArrayBuffer,
        metadata: options.metadata ?? {},
      });
      return { modified: true };
    },
    async get(key: string, options: { type?: string } = {}) {
      const entry = entries.get(key);
      if (!entry) return null;

      if (options.type === "arrayBuffer") return entry.data;

      return new TextDecoder().decode(entry.data);
    },
    async delete(key: string) {
      entries.delete(key);
    },
    list(options: { prefix?: string; paginate?: boolean } = {}) {
      const blobs = [...entries.keys()]
        .filter((key) => key.startsWith(options.prefix ?? ""))
        .map((key) => ({ key, etag: "etag" }));

      const result = { blobs, directories: [] as string[] };

      if (options.paginate) {
        return (async function* () {
          yield result;
        })();
      }

      return Promise.resolve(result);
    },
    entries,
  };

  return { store, entries };
});

const aws = vi.hoisted(() => ({
  send: vi.fn(),
  getSignedUrl: vi.fn(
    async (
      _client: { config: Record<string, unknown> },
      command: { kind: string; input: Record<string, unknown> },
      options: { expiresIn: number },
    ) =>
      `https://r2.test/${String(command.input.Key)}?kind=${command.kind}&expiresIn=${options.expiresIn}`,
  ),
}));

vi.mock("@netlify/blobs", () => ({
  getStore: vi.fn(() => netlify.store),
}));

vi.mock("@/lib/session", () => ({
  getSession: async () => sessionMock.current,
}));

vi.mock("@aws-sdk/client-s3", () => {
  class Command {
    kind = "Unknown";
    input: Record<string, unknown>;

    constructor(input: Record<string, unknown>) {
      this.input = input;
    }
  }

  class S3Client {
    config: Record<string, unknown>;

    constructor(config: Record<string, unknown>) {
      this.config = config;
    }

    send(command: unknown) {
      return aws.send(command);
    }
  }

  class PutObjectCommand extends Command {
    override kind = "PutObject";
  }
  class GetObjectCommand extends Command {
    override kind = "GetObject";
  }
  class DeleteObjectCommand extends Command {
    override kind = "DeleteObject";
  }
  class ListObjectsV2Command extends Command {
    override kind = "ListObjectsV2";
  }
  class DeleteObjectsCommand extends Command {
    override kind = "DeleteObjects";
  }

  return {
    S3Client,
    PutObjectCommand,
    GetObjectCommand,
    DeleteObjectCommand,
    ListObjectsV2Command,
    DeleteObjectsCommand,
  };
});

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: aws.getSignedUrl,
}));

import { GET as downloadGET } from "@/app/api/storage/download/route";
import { PUT as uploadPUT } from "@/app/api/storage/upload/route";
import {
  assertUserKey,
  buildUserKey,
  createDownloadUrl,
  createUploadUrl,
  deleteObject,
  deleteUserObjects,
  putObject,
  readObject,
  storageStatus,
} from "@/lib/storage/blob";
import { MAX_UPLOAD_BYTES } from "@/lib/storage/limits";
import {
  resolveStorageProvider,
  storageProviderLabel,
} from "@/lib/storage/provider";

function signInAs(userId: string) {
  sessionMock.current = {
    user: { id: userId, email: `${userId}@example.test`, name: "Tester" },
    session: { id: "session-1" },
  };
}

function useNetlify() {
  process.env.STORAGE_PROVIDER = "netlify-blobs";
  process.env.NETLIFY_SITE_ID = "site-1";
  process.env.NETLIFY_AUTH_TOKEN = "token-1";
}

function useR2() {
  process.env.STORAGE_PROVIDER = "r2";
  process.env.R2_ACCOUNT_ID = "account-1";
  process.env.R2_ACCESS_KEY_ID = "key-1";
  process.env.R2_SECRET_ACCESS_KEY = "secret-1";
  process.env.R2_BUCKET = "applypilot-private";
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionMock.current = null;
  netlify.entries.clear();
});

afterEach(() => {
  delete process.env.STORAGE_PROVIDER;
  delete process.env.NETLIFY_SITE_ID;
  delete process.env.NETLIFY_AUTH_TOKEN;
  delete process.env.R2_ACCOUNT_ID;
  delete process.env.R2_ACCESS_KEY_ID;
  delete process.env.R2_SECRET_ACCESS_KEY;
  delete process.env.R2_BUCKET;
  delete process.env.R2_ENDPOINT;
});

describe("storage provider selection", () => {
  it("auto-detects R2, then Vercel Blob, then Netlify Blobs", () => {
    expect(resolveStorageProvider()).toBeNull();

    useNetlify();
    delete process.env.STORAGE_PROVIDER;
    expect(resolveStorageProvider()).toBe("netlify-blobs");
    expect(storageProviderLabel()).toBe("Netlify Blobs");

    process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_test";
    expect(resolveStorageProvider()).toBe("vercel-blob");
    expect(storageProviderLabel()).toBe("Vercel Blob");

    useR2();
    delete process.env.STORAGE_PROVIDER;
    expect(resolveStorageProvider()).toBe("r2");
    expect(storageProviderLabel()).toBe("S3-compatible storage");

    delete process.env.BLOB_READ_WRITE_TOKEN;
  });

  it("honours an explicit provider and fails closed without its credentials", () => {
    process.env.STORAGE_PROVIDER = "r2";
    expect(resolveStorageProvider()).toBeNull();
    expect(storageStatus()).toBe("not_configured");

    useR2();
    expect(resolveStorageProvider()).toBe("r2");
    expect(storageStatus()).toBe("configured");
  });
});

describe("Netlify Blobs backend", () => {
  beforeEach(() => {
    useNetlify();
  });

  it("returns authenticated same-origin upload and download URLs", async () => {
    const key = buildUserKey(USER_A, "My CV.pdf");

    await expect(
      createUploadUrl({ userId: USER_A, key, contentType: PDF }),
    ).resolves.toBe(`/api/storage/upload?key=${encodeURIComponent(key)}`);

    await expect(createDownloadUrl({ userId: USER_A, key })).resolves.toBe(
      `/api/storage/download?key=${encodeURIComponent(key)}`,
    );
  });

  it("round-trips objects and deletes only the owner's prefix", async () => {
    const keyA = buildUserKey(USER_A, "cv.pdf");
    const keyA2 = buildUserKey(USER_A, "export.docx");
    const keyB = buildUserKey(USER_B, "cv.pdf");

    await putObject({
      userId: USER_A,
      key: keyA,
      body: new Uint8Array([1, 2, 3]),
      contentType: PDF,
    });
    await putObject({
      userId: USER_A,
      key: keyA2,
      body: new Uint8Array([4, 5]),
      contentType: "application/pdf",
    });
    await putObject({
      userId: USER_B,
      key: keyB,
      body: new Uint8Array([9]),
      contentType: PDF,
    });

    await expect(readObject(keyA)).resolves.toEqual(new Uint8Array([1, 2, 3]));

    await deleteObject(keyA2);
    await expect(readObject(keyA2)).rejects.toThrow("could not be read");

    await expect(deleteUserObjects(USER_A)).resolves.toBe(1);
    expect(netlify.entries.has(keyA)).toBe(false);
    expect(netlify.entries.has(keyB)).toBe(true);
  });

  it("rejects a second write to the same key", async () => {
    const key = buildUserKey(USER_A, "cv.pdf");

    await putObject({
      userId: USER_A,
      key,
      body: new Uint8Array([1]),
      contentType: PDF,
    });

    await expect(
      putObject({
        userId: USER_A,
        key,
        body: new Uint8Array([2]),
        contentType: PDF,
      }),
    ).rejects.toThrow("already exists");
  });
});

describe("storage routes for Netlify Blobs", () => {
  beforeEach(() => {
    useNetlify();
  });

  it("requires a session and rejects keys outside the account prefix", async () => {
    const keyA = buildUserKey(USER_A, "cv.pdf");

    const unauth = await uploadPUT(
      new Request(
        `http://localhost/api/storage/upload?key=${encodeURIComponent(keyA)}`,
        {
          method: "PUT",
          headers: { "content-type": PDF },
          body: new Uint8Array([1, 2, 3]),
        },
      ),
    );
    expect(unauth.status).toBe(401);

    signInAs(USER_B);
    const foreign = await uploadPUT(
      new Request(
        `http://localhost/api/storage/upload?key=${encodeURIComponent(keyA)}`,
        {
          method: "PUT",
          headers: { "content-type": PDF },
          body: new Uint8Array([1, 2, 3]),
        },
      ),
    );
    expect(foreign.status).toBe(403);
  });

  it("enforces the allowed content type and 10 MB ceiling", async () => {
    signInAs(USER_A);
    const key = buildUserKey(USER_A, "cv.pdf");

    const wrongType = await uploadPUT(
      new Request(
        `http://localhost/api/storage/upload?key=${encodeURIComponent(key)}`,
        {
          method: "PUT",
          headers: { "content-type": "text/html" },
          body: new Uint8Array([1]),
        },
      ),
    );
    expect(wrongType.status).toBe(415);

    const tooLarge = await uploadPUT(
      new Request(
        `http://localhost/api/storage/upload?key=${encodeURIComponent(key)}`,
        {
          method: "PUT",
          headers: {
            "content-type": PDF,
            "content-length": String(MAX_UPLOAD_BYTES + 1),
          },
          body: new Uint8Array([1]),
        },
      ),
    );
    expect(tooLarge.status).toBe(413);
    expect(netlify.entries.size).toBe(0);
  });

  it("stores an upload and serves it back as a safe attachment", async () => {
    signInAs(USER_A);
    const key = buildUserKey(USER_A, "My CV.pdf");

    const upload = await uploadPUT(
      new Request(
        `http://localhost/api/storage/upload?key=${encodeURIComponent(key)}`,
        {
          method: "PUT",
          headers: { "content-type": PDF },
          body: new Uint8Array([37, 80, 68, 70]),
        },
      ),
    );
    expect(upload.status).toBe(201);
    await expect(upload.json()).resolves.toEqual({ ok: true });
    expect(netlify.entries.get(key)?.metadata).toEqual({ contentType: PDF });

    const download = await downloadGET(
      new Request(
        `http://localhost/api/storage/download?key=${encodeURIComponent(key)}`,
      ),
    );
    expect(download.status).toBe(200);
    expect(new Uint8Array(await download.arrayBuffer())).toEqual(
      new Uint8Array([37, 80, 68, 70]),
    );
    expect(download.headers.get("content-type")).toBe(PDF);
    expect(download.headers.get("x-content-type-options")).toBe("nosniff");
    expect(download.headers.get("cache-control")).toBe("private, no-store");
    expect(download.headers.get("content-disposition")).toMatch(
      /^attachment; filename="[A-Za-z0-9._-]+"$/,
    );
  });

  it("refuses download for another account and hides missing objects", async () => {
    const keyA = buildUserKey(USER_A, "cv.pdf");
    await putObject({
      userId: USER_A,
      key: keyA,
      body: new Uint8Array([1]),
      contentType: PDF,
    });

    const unauth = await downloadGET(
      new Request(
        `http://localhost/api/storage/download?key=${encodeURIComponent(keyA)}`,
      ),
    );
    expect(unauth.status).toBe(401);

    signInAs(USER_B);
    const foreign = await downloadGET(
      new Request(
        `http://localhost/api/storage/download?key=${encodeURIComponent(keyA)}`,
      ),
    );
    expect(foreign.status).toBe(403);

    signInAs(USER_A);
    const missingKey = buildUserKey(USER_A, "missing.pdf");
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const missing = await downloadGET(
      new Request(
        `http://localhost/api/storage/download?key=${encodeURIComponent(missingKey)}`,
      ),
    );
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ error: "not_found" });
    errorSpy.mockRestore();
  });

  it("requires a user prefix to pass assertUserKey", () => {
    expect(() => assertUserKey(USER_A, `users/${USER_B}/cv.pdf`)).toThrow();
  });
});

describe("R2/S3-compatible backend", () => {
  beforeEach(() => {
    useR2();
  });

  it("presigns an upload with content type, size, and short TTL", async () => {
    const key = buildUserKey(USER_A, "cv.pdf");

    const url = await createUploadUrl({
      userId: USER_A,
      key,
      contentType: PDF,
      sizeBytes: 1234,
    });

    expect(url).toBe(`https://r2.test/${key}?kind=PutObject&expiresIn=900`);

    const [client, command] = aws.getSignedUrl.mock.calls[0] as [
      { config: Record<string, unknown> },
      { kind: string; input: Record<string, unknown> },
      unknown,
    ];
    expect(client.config).toMatchObject({
      region: "auto",
      endpoint: "https://account-1.r2.cloudflarestorage.com",
      forcePathStyle: true,
      credentials: { accessKeyId: "key-1", secretAccessKey: "secret-1" },
    });
    expect(command.input).toMatchObject({
      Bucket: "applypilot-private",
      Key: key,
      ContentType: PDF,
      ContentLength: 1234,
    });
  });

  it("puts, reads, deletes, and presigns downloads through the client", async () => {
    const key = buildUserKey(USER_A, "cv.pdf");

    await putObject({
      userId: USER_A,
      key,
      body: new Uint8Array([1, 2]),
      contentType: PDF,
    });
    expect(aws.send).toHaveBeenCalledTimes(1);
    expect(
      (
        aws.send.mock.calls[0][0] as {
          kind: string;
          input: Record<string, unknown>;
        }
      ).kind,
    ).toBe("PutObject");

    aws.send.mockResolvedValueOnce({
      Body: {
        transformToByteArray: async () => new Uint8Array([1, 2]),
      },
    });
    await expect(readObject(key)).resolves.toEqual(new Uint8Array([1, 2]));

    await deleteObject(key);
    expect((aws.send.mock.calls.at(-1)?.[0] as { kind: string }).kind).toBe(
      "DeleteObject",
    );

    const url = await createDownloadUrl({
      userId: USER_A,
      key,
      expiresIn: 60,
    });
    expect(url).toBe(`https://r2.test/${key}?kind=GetObject&expiresIn=60`);
  });

  it("deletes every object under the user's prefix in batches", async () => {
    aws.send.mockImplementation(async (command: { kind: string }) => {
      if (command.kind === "ListObjectsV2") {
        return {
          Contents: [
            { Key: `users/${USER_A}/one.pdf` },
            { Key: `users/${USER_A}/two.pdf` },
          ],
          IsTruncated: false,
        };
      }

      return {};
    });

    await expect(deleteUserObjects(USER_A)).resolves.toBe(2);

    const deleteCall = aws.send.mock.calls.find(
      ([command]) => (command as { kind: string }).kind === "DeleteObjects",
    );
    expect(
      (deleteCall?.[0] as { input: { Delete: { Objects: { Key: string }[] } } })
        .input.Delete.Objects,
    ).toEqual([
      { Key: `users/${USER_A}/one.pdf` },
      { Key: `users/${USER_A}/two.pdf` },
    ]);
  });
});
