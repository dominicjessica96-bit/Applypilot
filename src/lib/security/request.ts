import { randomUUID } from "node:crypto";

export type RequestContext = {
  requestId: string;
  ip: string;
};

export function requestContextFrom(headers: Headers): RequestContext {
  const forwarded = headers.get("x-forwarded-for");
  const ip =
    forwarded?.split(",")[0]?.trim() ||
    headers.get("x-real-ip")?.trim() ||
    "unknown";

  return {
    requestId: headers.get("x-request-id")?.trim() || randomUUID(),
    ip,
  };
}
