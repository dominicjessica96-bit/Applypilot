/**
 * Log scrubber. Application logs must never contain CV text, emails, tokens,
 * passwords, or signed URLs. Call `redactForLog` on any free-form value before
 * it reaches `console.*`.
 */
const SECRET_PATTERNS: RegExp[] = [
  /\b[A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|API_KEY|KEY)[A-Z0-9_]*\s*[=:]\s*\S+/gi,
  /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
  /\b(sk|pk|rk)_(live|test)_[A-Za-z0-9]+/g,
  /\b[A-Za-z0-9_-]{24,}\.[A-Za-z0-9_-]{6,}\b/g,
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g,
  /\b(?:\d{1,3}\.){3}\d{1,3}\b/g,
];

const MAX_LOG_LENGTH = 300;

export function redactForLog(value: unknown): string {
  let text: string;

  if (value instanceof Error) {
    text = `${value.name}: ${value.message}`;
  } else if (typeof value === "string") {
    text = value;
  } else {
    try {
      text = JSON.stringify(value) ?? String(value);
    } catch {
      text = "[unserializable]";
    }
  }

  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern, "[redacted]");
  }

  // Collapse newlines so one log call cannot forge additional log lines.
  text = text.replace(/[\r\n]+/g, " ").trim();

  return text.length > MAX_LOG_LENGTH
    ? `${text.slice(0, MAX_LOG_LENGTH)}…`
    : text;
}

export function logFailure(scope: string, error: unknown): void {
  console.error(`[${scope}] ${redactForLog(error)}`);
}
