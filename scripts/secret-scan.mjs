#!/usr/bin/env node
/**
 * Lightweight secret scan over git-tracked text files. Exits non-zero if a
 * high-confidence credential pattern is found. Runs in CI and locally.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";

const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".ico",
  ".pdf",
  ".docx",
  ".woff",
  ".woff2",
  ".ttf",
  ".zip",
  ".gz",
  ".sqlite",
]);

const SKIP_FILES = new Set([".env.example", "package-lock.json"]);

const PATTERNS = [
  {
    name: "private key block",
    regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/,
  },
  { name: "AWS access key id", regex: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: "Resend API key", regex: /\bre_[A-Za-z0-9_]{20,}\b/ },
  { name: "Stripe secret key", regex: /\bsk_(?:live|test)_[A-Za-z0-9]{20,}\b/ },
  { name: "Brevo API key", regex: /\bxkeysib-[A-Za-z0-9-]{20,}\b/ },
  {
    name: "Vercel Blob token",
    regex: /\bvercel_blob_(?:rw|r)_[A-Za-z0-9_]{20,}\b/,
  },
  { name: "OpenAI API key", regex: /\bsk-[A-Za-z0-9_-]{32,}\b/ },
  { name: "Anthropic API key", regex: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/ },
  {
    name: "database URL with password",
    regex:
      /\bpostgres(?:ql)?:\/\/[^:\s'"]+:(?!password\b|PASSWORD\b)[^@\s'"]{6,}@/,
  },
];

function trackedFiles() {
  try {
    const output = execFileSync("git", ["ls-files", "-z"], {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
    });
    return output.split("\0").filter(Boolean);
  } catch {
    console.error("[secret-scan] git is required to list tracked files.");
    process.exit(2);
  }
}

const findings = [];

for (const file of trackedFiles()) {
  if (SKIP_FILES.has(file) || file.endsWith(".md")) continue;

  const ext = path.extname(file).toLowerCase();
  if (BINARY_EXTENSIONS.has(ext)) continue;

  let text;
  try {
    const buffer = readFileSync(file);
    if (buffer.length > 2 * 1024 * 1024) continue;
    if (buffer.includes(0)) continue;
    text = buffer.toString("utf8");
  } catch {
    continue;
  }

  const lines = text.split(/\r?\n/);
  lines.forEach((line, index) => {
    for (const pattern of PATTERNS) {
      if (pattern.regex.test(line)) {
        findings.push(`${file}:${index + 1}: possible ${pattern.name}`);
      }
    }
  });
}

if (findings.length > 0) {
  console.error("[secret-scan] Possible secrets found:");
  for (const finding of findings) console.error(`  ${finding}`);
  process.exit(1);
}

console.log("[secret-scan] No high-confidence secrets found in tracked files.");
