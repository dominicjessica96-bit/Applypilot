import { randomUUID } from "node:crypto";

import { clientIpFromHeaders } from "@/lib/security/client-ip";

export type RequestContext = {
  requestId: string;
  ip: string;
};

export function requestContextFrom(headers: Headers): RequestContext {
  return {
    requestId: headers.get("x-request-id")?.trim() || randomUUID(),
    ip: clientIpFromHeaders(headers),
  };
}
