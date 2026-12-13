import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";

type AuditRequest = {
  method: string;
  header?: (name: string) => string | undefined;
};

function requestHeader(request: AuditRequest, name: string) {
  const webHeaders = (
    request as AuditRequest & {
      headers?: { get?: (headerName: string) => string | null };
    }
  ).headers;
  return request.header?.(name) ?? webHeaders?.get?.(name) ?? null;
}

function actorReference(userId: string) {
  const key = process.env.API_AUDIT_HASH_KEY ?? process.env.API_JWT_SECRET;
  if (!key) return "unavailable";
  return crypto
    .createHmac("sha256", key)
    .update(userId)
    .digest("hex")
    .slice(0, 24);
}

function safeRequestId(request: AuditRequest) {
  const supplied = requestHeader(request, "x-request-id") ?? "";
  return /^[A-Za-z0-9._:-]{1,100}$/.test(supplied)
    ? supplied
    : crypto.randomUUID();
}

export function auditIdentityEvent(
  request: AuditRequest,
  event:
    | "identity_login_succeeded"
    | "identity_login_failed"
    | "identity_token_issued"
    | "identity_rate_limited"
    | "api_authentication_denied",
  details: {
    outcome: "success" | "denied" | "limited";
    clientType?: string;
    clientId?: string;
    municipalityId?: string;
    actorId?: string;
    reason?:
      | "invalid_credentials"
      | "invalid_request"
      | "provider_unavailable"
      | "missing_token"
      | "invalid_token";
    httpStatus?: number;
  },
) {
  if (process.env.NODE_ENV === "test") return;
  const { actorId, ...safeDetails } = details;
  console.info(
    JSON.stringify({
      event,
      requestId: safeRequestId(request),
      method: request.method,
      status:
        details.httpStatus ??
        (details.outcome === "success"
          ? 200
          : details.outcome === "limited"
            ? 429
            : 401),
      actorRef: actorId ? actorReference(actorId) : undefined,
      ...safeDetails,
    }),
  );
}

/** Logs mínimos de auditoria: nunca inclui token, credencial, query ou body. */
export function auditAuthenticatedRequest(
  request: Request,
  response: Response,
  next: NextFunction,
) {
  const requestId = safeRequestId(request);
  response.setHeader("X-Request-Id", requestId);
  const startedAt = Date.now();
  response.once("finish", () => {
    if (process.env.NODE_ENV === "test") return;
    const user = request.user;
    if (!user) return;
    const route = request.route?.path;
    const event = {
      event: "api_access",
      requestId,
      method: request.method,
      route: typeof route === "string" ? route : "unmatched",
      status: response.statusCode,
      durationMs: Date.now() - startedAt,
      actorRef: actorReference(user.id),
      role: user.role,
      municipalityId: user.municipalityId,
      clientType: user.clientType,
      clientId: user.clientType === "INTEGRATION" ? user.clientId : undefined,
    };
    console.info(JSON.stringify(event));
  });
  return next();
}
