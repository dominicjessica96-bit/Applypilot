/**
 * Lighthouse budget check.
 *
 * Usage:
 *   npm run audit:lighthouse -- --url http://localhost:3000/privacy
 *
 * Requires the Lighthouse CLI (for example `npx --yes lighthouse@12 --version`
 * once, or install `lighthouse` as a dev dependency) and a Chromium binary.
 * This script does not fake results: if Lighthouse is unavailable it exits
 * non-zero with install instructions instead of reporting a pass.
 *
 * Budgets (docs/PERF_A11Y_REPORT.md):
 * - performance score >= 0.90
 * - accessibility score >= 0.95
 * - LCP <= 2500 ms
 * - CLS <= 0.1
 * - total blocking time <= 200 ms
 * - first-load JS from the built app: see `npm run size:check`
 */
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);

function option(name) {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : undefined;
}

const targetUrl = option("url") ?? "http://localhost:3000/";
const preset = option("preset") ?? "desktop";
const outDir = path.resolve(process.cwd(), "lighthouse-report");
const reportPath = path.join(outDir, "lighthouse.json");

const budgets = {
  performance: 0.9,
  accessibility: 0.95,
  lcpMs: 2500,
  cls: 0.1,
  tbtMs: 200,
};

const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const version = spawnSync(npx, ["--no-install", "lighthouse", "--version"], {
  encoding: "utf8",
  shell: process.platform === "win32",
});

if (version.status !== 0) {
  console.error(
    "Lighthouse CLI is not installed locally. Install it with `npm install -D lighthouse` (or run `npx --yes lighthouse@12 --version`) and a Chromium binary, then re-run.",
  );
  process.exit(1);
}

mkdirSync(outDir, { recursive: true });
rmSync(reportPath, { force: true });

const lighthouseArgs = [
  "lighthouse",
  targetUrl,
  "--quiet",
  "--output=json",
  `--output-path=${reportPath}`,
  "--chrome-flags=--headless=new --no-sandbox",
  "--only-categories=performance,accessibility,best-practices,seo",
];

if (preset === "mobile") {
  lighthouseArgs.push("--preset=perf");
}

const run = spawnSync(npx, lighthouseArgs, {
  stdio: "inherit",
  shell: process.platform === "win32",
});

if (run.status !== 0) {
  console.error(`Lighthouse failed for ${targetUrl}.`);
  process.exit(run.status ?? 1);
}

const report = JSON.parse(readFileSync(reportPath, "utf8"));
const scores = {
  performance: report.categories.performance?.score ?? 0,
  accessibility: report.categories.accessibility?.score ?? 0,
};
const metrics = {
  lcpMs: report.audits["largest-contentful-paint"]?.numericValue ?? Infinity,
  cls: report.audits["cumulative-layout-shift"]?.numericValue ?? Infinity,
  tbtMs: report.audits["total-blocking-time"]?.numericValue ?? Infinity,
};

const failures = [];

if (scores.performance < budgets.performance) {
  failures.push(
    `performance ${scores.performance.toFixed(2)} < ${budgets.performance}`,
  );
}
if (scores.accessibility < budgets.accessibility) {
  failures.push(
    `accessibility ${scores.accessibility.toFixed(2)} < ${budgets.accessibility}`,
  );
}
if (metrics.lcpMs > budgets.lcpMs) {
  failures.push(`LCP ${Math.round(metrics.lcpMs)} ms > ${budgets.lcpMs} ms`);
}
if (metrics.cls > budgets.cls) {
  failures.push(`CLS ${metrics.cls.toFixed(3)} > ${budgets.cls}`);
}
if (metrics.tbtMs > budgets.tbtMs) {
  failures.push(`TBT ${Math.round(metrics.tbtMs)} ms > ${budgets.tbtMs} ms`);
}

console.log(`Lighthouse ${targetUrl} (${preset})`);
console.log(`  performance:  ${scores.performance.toFixed(2)}`);
console.log(`  accessibility: ${scores.accessibility.toFixed(2)}`);
console.log(`  LCP: ${Math.round(metrics.lcpMs)} ms`);
console.log(`  CLS: ${metrics.cls.toFixed(3)}`);
console.log(`  TBT: ${Math.round(metrics.tbtMs)} ms`);

if (failures.length > 0) {
  console.error(`Budget failures:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}

console.log("All Lighthouse budgets passed.");
