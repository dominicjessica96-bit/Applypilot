#!/usr/bin/env node
/**
 * Production dependency audit with a small, explicit allowlist.
 *
 * Runs `npm audit --omit=dev --json` and fails on any high or critical finding
 * except the advisories below. Each exception must name the exact advisory URL
 * and explain why it is accepted; a new advisory or an available fix still fails
 * the gate so the exception cannot silently cover future issues.
 */
import { execSync } from "node:child_process";

/**
 * domutils is pulled in only by `@react-email/render` (via html-to-text ->
 * htmlparser2) when rendering our own React email templates to HTML/plain text.
 * The parser never receives attacker-controlled HTML: user-provided values
 * (names, URLs) are inserted as escaped text nodes, not markup. No fixed
 * domutils is available in the dependency range, and the advisories are
 * denial-of-service issues triggered by deeply nested HTML documents.
 */
const ALLOWED_ADVISORIES = new Map([
  [
    "https://github.com/advisories/GHSA-42h4-gpjh-8xhf",
    "domutils removeSubsets CPU use (email template HTML is trusted/escaped)",
  ],
  [
    "https://github.com/advisories/GHSA-qx47-vpjg-465w",
    "domutils find/findAll quadratic time (trusted template HTML)",
  ],
  [
    "https://github.com/advisories/GHSA-f3vc-4w2g-4762",
    "domutils text extraction stack overflow (trusted template HTML)",
  ],
  [
    "https://github.com/advisories/GHSA-5pwf-qwq7-cwxj",
    "domutils findOne/existsOne/getElementById stack overflow (trusted template HTML)",
  ],
  [
    "https://github.com/advisories/GHSA-pvqx-4ghw-x6gp",
    "domutils node comparison quadratic time (trusted template HTML)",
  ],
  [
    "https://github.com/advisories/GHSA-67qx-9g9r-35qr",
    "domutils nested feed items media amplification (trusted template HTML)",
  ],
]);

function runAudit() {
  try {
    return execSync("npm audit --omit=dev --json", {
      encoding: "utf8",
      maxBuffer: 32 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    const stdout = error.stdout?.toString();
    if (stdout) return stdout;
    console.error(
      `[audit] npm audit could not run: ${error.message ?? "unknown error"}`,
    );
    process.exit(2);
  }
}

let report;
try {
  report = JSON.parse(runAudit());
} catch {
  console.error("[audit] Could not parse npm audit JSON output.");
  process.exit(2);
}

if (report.error) {
  console.error(
    `[audit] npm audit failed: ${report.error.summary ?? report.error.code ?? "unknown error"}`,
  );
  process.exit(2);
}

const vulnerabilities = report.vulnerabilities ?? {};
const allowedPackages = new Set();
const accepted = [];

// Resolve transitively: domutils is accepted first, then the packages whose
// only path to a high/critical issue runs through domutils.
let changed = true;
while (changed) {
  changed = false;
  for (const [name, vuln] of Object.entries(vulnerabilities)) {
    if (allowedPackages.has(name)) continue;
    if (vuln.severity !== "high" && vuln.severity !== "critical") continue;

    const vias = Array.isArray(vuln.via) ? vuln.via : [];
    const advisories = vias.filter((via) => typeof via === "object");
    const dependencies = vias.filter((via) => typeof via === "string");

    if (advisories.length === 0 && dependencies.length === 0) continue;

    const advisoriesAccepted = advisories.every((advisory) =>
      ALLOWED_ADVISORIES.has(advisory.url),
    );
    const dependenciesAccepted = dependencies.every((dependency) =>
      allowedPackages.has(dependency),
    );

    if (!advisoriesAccepted || !dependenciesAccepted) continue;

    // If a fix exists, the exception must not hide it.
    if (vuln.fixAvailable !== false) continue;

    allowedPackages.add(name);
    for (const advisory of advisories) {
      accepted.push({
        package: name,
        severity: vuln.severity,
        url: advisory.url,
        title: advisory.title,
      });
    }
    changed = true;
  }
}

const blocking = Object.entries(vulnerabilities).filter(
  ([name, vuln]) =>
    (vuln.severity === "high" || vuln.severity === "critical") &&
    !allowedPackages.has(name),
);

const moderate = Object.values(vulnerabilities).filter(
  (vuln) => vuln.severity === "moderate",
).length;

if (accepted.length > 0) {
  console.log(
    `[audit] Accepted ${accepted.length} high/critical advisory finding(s) through documented exceptions:`,
  );
  for (const item of accepted) {
    console.log(
      `  - ${item.package} (${item.severity}): ${item.url} — ${ALLOWED_ADVISORIES.get(item.url)}`,
    );
  }
}

if (moderate > 0) {
  console.log(
    `[audit] ${moderate} moderate finding(s) ignored by the high/critical gate.`,
  );
}

if (blocking.length > 0) {
  console.error("[audit] Unaccepted high/critical production findings:");
  for (const [name, vuln] of blocking) {
    console.error(
      `  - ${name} (${vuln.severity}): fix=${JSON.stringify(vuln.fixAvailable)}`,
    );
    for (const via of vuln.via ?? []) {
      if (typeof via === "object") {
        console.error(`      ${via.url} — ${via.title}`);
      } else {
        console.error(`      via ${via}`);
      }
    }
  }
  process.exit(1);
}

if (blocking.length === 0 && accepted.length === 0) {
  console.log("[audit] No high/critical production dependency findings.");
}
