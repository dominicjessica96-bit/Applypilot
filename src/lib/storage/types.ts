import type { StorageProviderName } from "./provider";

export type UploadUrlInput = {
  key: string;
  contentType: string;
  expiresIn?: number;
  sizeBytes?: number;
};

export type DownloadUrlInput = {
  key: string;
  expiresIn?: number;
};

export type PutObjectInput = {
  key: string;
  body: Uint8Array | Buffer;
  contentType: string;
};

export type StorageBackend = {
  readonly name: StorageProviderName;
  checkHealth(): Promise<void>;
  createUploadUrl(input: UploadUrlInput): Promise<string>;
  createDownloadUrl(input: DownloadUrlInput): Promise<string>;
  putObject(input: PutObjectInput): Promise<void>;
  readObject(key: string): Promise<Uint8Array>;
  deleteObject(key: string): Promise<void>;
  deleteUserObjects(userId: string): Promise<number>;
};
