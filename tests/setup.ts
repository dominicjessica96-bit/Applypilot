/**
 * Test environment. Runs before any test module imports `@/lib/env`.
 * The embedded database stays in memory so tests never touch local data.
 */
// Vitest sets NODE_ENV=test before setup files run.
process.env.PGLITE_PATH = "memory://";

// Tests truncate every table between runs. Never allow a developer's shell or
// .env file to point them at a real database.
delete process.env.DATABASE_URL;
process.env.BETTER_AUTH_SECRET =
  "test-only-secret-that-is-long-enough-for-better-auth";
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";

// Storage tests assert the "not configured" behaviour, so make sure no real
// credentials leak in from the developer's shell.
delete process.env.STORAGE_PROVIDER;
delete process.env.R2_ACCOUNT_ID;
delete process.env.R2_ACCESS_KEY_ID;
delete process.env.R2_SECRET_ACCESS_KEY;
delete process.env.R2_BUCKET;
delete process.env.R2_ENDPOINT;
delete process.env.R2_REGION;
delete process.env.NETLIFY;
delete process.env.NETLIFY_BLOBS_CONTEXT;
delete process.env.NETLIFY_SITE_ID;
delete process.env.NETLIFY_AUTH_TOKEN;
delete process.env.BLOB_READ_WRITE_TOKEN;
