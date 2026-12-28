#!/usr/bin/env node
/**
 * Bundle budget check for client JavaScript emitted under `.next/static`.
 * Fails when the total uncompressed JS or the largest single chunk exceeds
 * the budget. Override with BUNDLE_TOTAL_BUDGET_BYTES / BUNDLE_CHUNK_BUDGET_BYTES.
 */
import { readdirSync, statSync } from "node:fs";
import path from "node:path";

const totalBudget = Number(
  process.env.BUNDLE_TOTAL_BUDGET_BYTES ?? 5 * 1024 * 1024,
);
const chunkBudget = Number(
  process.env.BUNDLE_CHUNK_BUDGET_BYTES ?? 2 * 1024 * 1024,
);

function walk(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(full));
    else if (entry.name.endsWith(".js") || entry.name.endsWith(".mjs")) {
      files.push({ path: full, size: statSync(full).size });
    }
  }
  return files;
}

const root = path.join(process.cwd(), ".next", "static");
const files = walk(root);
const total = files.reduce((sum, file) => sum + file.size, 0);
const largest = files.sort((a, b) => b.size - a.size)[0];

const format = (bytes) => `${(bytes / 1024).toFixed(1)} KiB`;

console.log(
  `[bundle] ${files.length} JS files, total ${format(total)} (budget ${format(totalBudget)})`,
);
if (largest) {
  console.log(
    `[bundle] largest chunk ${largest.path.replace(process.cwd(), ".")} ${format(largest.size)} (budget ${format(chunkBudget)})`,
  );
}

let failed = false;
if (total > totalBudget) {
  console.error("[bundle] Total JS budget exceeded.");
  failed = true;
}
if (largest && largest.size > chunkBudget) {
  console.error("[bundle] Largest chunk budget exceeded.");
  failed = true;
}

if (failed) process.exit(1);
