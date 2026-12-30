import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";

type AuditRequest = {
  method: string;
  header?: (name: string) => string | undefined;
  user?: {
    id: string;
    role: string;
    municipalityId: string;
    isPlatformAdmin?: boolean;
  };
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

export function apiRequestOrigin(request: AuditRequest) {
  return requestHeader(request, "x-vigia-origin")?.toLowerCase() === "next-bff"
    ? "next-bff"
    : "client";
}

export function formatApiV1Log(input: {
  origin: "next-bff" | "client";
  requestId: string;
  method: string;
  route: string;
  status: number;
  durationMs: number;
  role: string;
  municipalityId: string;
}) {
  return `[API:V1] [origem=${input.origin}] [req=${input.requestId}] ${input.method} ${input.route} → ${input.status} · ${input.durationMs}ms · ${input.role} · ${input.municipalityId}`;
}

export function auditIdentityEvent(
  request: AuditRequest,
  event:
    | "identity_login_succeeded"
    | "identity_login_failed"
    | "identity_token_issued"
    | "identity_first_access_password_changed"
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
      | "instance_host_missing"
      | "instance_host_unresolved"
      | "host_without_tenant"
      | "tenant_account_not_found"
      | "platform_admin_anchor_not_found"
      | "account_locked"
      | "password_mismatch"
      | "account_inactive"
      | "invalid_persisted_role"
      | "temporary_password_expired"
      | "missing_token"
      | "invalid_token";
    diagnosticCode?: string;
    httpStatus?: number;
  },
) {
  if (process.env.NODE_ENV === "test") return;
  const { actorId, diagnosticCode, ...safeDetails } = details;
  const safeDiagnosticCode = diagnosticCode
    ? /^[A-Za-z0-9_.:-]{1,80}$/.test(diagnosticCode)
      ? diagnosticCode
      : "UNCLASSIFIED"
    : undefined;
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
      diagnosticCode: safeDiagnosticCode,
      ...safeDetails,
    }),
  );
}

/** Registra apenas o escopo autenticado; nunca inclui o tenant solicitado. */
export function auditTenantScopeDenied(
  request: AuditRequest,
  reason:
    | "municipality_mismatch"
    | "tenant_context_mismatch"
    | "platform_mismatch",
  status: 401 | 403 | 404 = 403,
) {
  if (process.env.NODE_ENV === "test") return;
  const user = request.user;
  console.info(
    JSON.stringify({
      event: "api_tenant_scope_denied",
      requestId: safeRequestId(request),
      method: request.method,
      status,
      role: user?.role ?? "ANON",
      municipalityId: user?.municipalityId ?? "unknown",
      actorRef: user ? actorReference(user.id) : undefined,
      reason,
    }),
  );
}

export function auditGlobalAdminTenantAccess(
  request: AuditRequest,
  sessionMunicipalityId: string,
  targetMunicipalityId: string,
) {
  if (process.env.NODE_ENV === "test" || !request.user?.isPlatformAdmin) return;
  console.info(
    JSON.stringify({
      event: "platform_admin_cross_tenant_access",
      requestId: safeRequestId(request),
      method: request.method,
      outcome: "authorized",
      role: request.user.role,
      actorRef: actorReference(request.user.id),
      sessionMunicipalityId,
      targetMunicipalityId,
    }),
  );
}

export function auditGlobalAdminTenantDenied(
  request: AuditRequest,
  targetMunicipalityId: string,
  reason: "platform_mismatch",
) {
  if (process.env.NODE_ENV === "test" || !request.user?.isPlatformAdmin) return;
  console.warn(
    JSON.stringify({
      event: "platform_admin_cross_tenant_denied",
      requestId: safeRequestId(request),
      method: request.method,
      status: 404,
      outcome: "denied",
      reason,
      role: request.user.role,
      actorRef: actorReference(request.user.id),
      sessionMunicipalityId: request.user.municipalityId,
      targetMunicipalityId,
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
    const route = request.route?.path;
    console.info(
      formatApiV1Log({
        origin: apiRequestOrigin(request),
        requestId,
        method: request.method,
        route: typeof route === "string" ? route : "unmatched",
        status: response.statusCode,
        durationMs: Date.now() - startedAt,
        role: user?.role ?? "ANON",
        municipalityId: user?.municipalityId ?? "unknown",
      }),
    );
  });
  return next();
}
