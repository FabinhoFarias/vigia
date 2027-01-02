import crypto from "node:crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { createTenantContext } from "../../domain/tenant-context";
import { auditTenantScopeDenied } from "./request-audit";
export { apiErrorHandler } from "./error-handler";

const codigoPorStatus: Record<number, string> = {
  400: "BAD_REQUEST",
  401: "UNAUTHENTICATED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  413: "PAYLOAD_TOO_LARGE",
  422: "UNPROCESSABLE",
  426: "HTTPS_REQUIRED",
  429: "RATE_LIMITED",
  503: "SERVICE_UNAVAILABLE",
};

export const requestContext: RequestHandler = (request, response, next) => {
  const supplied = request.header("x-request-id") ?? "";
  const requestId = /^[A-Za-z0-9._:-]{1,100}$/.test(supplied)
    ? supplied
    : crypto.randomUUID();
  response.locals.requestId = requestId;
  request.headers["x-request-id"] = requestId;
  response.setHeader("X-Request-Id", requestId);
  response.setHeader("Cache-Control", "private, no-store, max-age=0");
  const vary = new Set(
    String(response.getHeader("Vary") ?? "")
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );
  for (const header of [
    "Authorization",
    "Cookie",
    "Host",
    "X-Vigia-Instance-Host",
  ])
    vary.add(header);
  response.setHeader("Vary", [...vary].join(", "));

  const json = response.json.bind(response);
  response.json = ((body: unknown) => {
    const sendJson = (payload: unknown) => {
      // The Fastify/Express bridge returns a thenable from res.send(). Express
      // handlers conventionally return res.json(), so passing that thenable
      // back to Express 5's router triggers a deprecation warning. Preserve
      // Express' chaining contract while returning the response object itself.
      json(payload);
      return response;
    };
    if (
      response.statusCode >= 400 &&
      typeof body === "object" &&
      body !== null &&
      "error" in body
    ) {
      const source = (body as { error: unknown }).error;
      const details =
        typeof source === "object" && source !== null
          ? (source as {
              code?: unknown;
              message?: unknown;
              fields?: unknown[];
            })
          : undefined;
      const message =
        typeof source === "string"
          ? source
          : typeof details?.message === "string"
            ? details.message
            : "A solicitação não pôde ser processada.";
      const code =
        typeof details?.code === "string"
          ? details.code
          : (codigoPorStatus[response.statusCode] ?? "REQUEST_FAILED");
      return sendJson({
        error: {
          code,
          message,
          request_id: requestId,
          ...(Array.isArray(details?.fields) ? { fields: details.fields } : {}),
        },
      });
    }

    if (
      response.statusCode >= 200 &&
      response.statusCode < 300 &&
      response.statusCode !== 204 &&
      typeof body === "object" &&
      body !== null &&
      !Array.isArray(body) &&
      !("message" in body)
    ) {
      const message =
        response.statusCode === 201
          ? "Registro criado com sucesso."
          : response.statusCode === 202
            ? "Solicitação aceita para processamento."
            : request.method === "GET"
              ? "Consulta realizada com sucesso."
              : "Operação realizada com sucesso.";
      return sendJson({ message, ...body });
    }

    return sendJson(body);
  }) as Response["json"];

  return next();
};

export function validateBody(
  schema: z.ZodType,
  message: string,
): RequestHandler {
  return (request: Request, response: Response, next: NextFunction) => {
    const result = schema.safeParse(request.body);
    if (!result.success) {
      const fields = result.error.issues.map((issue) => ({
        path: issue.path.join("."),
        code: issue.code,
      }));
      return response.status(400).json({
        error: { code: "VALIDATION_ERROR", message, fields },
      });
    }
    request.body = result.data;
    return next();
  };
}

/** Contexto hierárquico montado somente a partir do principal validado no token. */
export const tenantRequestContext: RequestHandler = (
  request,
  response,
  next,
) => {
  const principal = request.user;
  if (!principal?.platformId || !principal.municipalityId) {
    return response.status(401).json({
      error: {
        code: "TENANT_CONTEXT_MISSING",
        message: "A sessão não contém plataforma e prefeitura autorizadas.",
      },
    });
  }
  const routeMunicipalityId = request.params.municipalityId;
  const municipalityId =
    principal.isPlatformAdmin === true &&
    principal.role === "ADMIN" &&
    principal.authType === "LOCAL"
      ? (Array.isArray(routeMunicipalityId)
          ? routeMunicipalityId[0]
          : routeMunicipalityId) || principal.municipalityId
      : principal.municipalityId;
  try {
    request.tenantContext = createTenantContext({
      plataformaId: principal.platformId,
      prefeituraId: municipalityId,
      secretariaIds: principal.secretariaIds ?? [],
      unidadeIds: principal.unidadeIds ?? [],
    });
  } catch {
    return response.status(401).json({
      error: {
        code: "TENANT_CONTEXT_INVALID",
        message: "O escopo da sessão não é válido.",
      },
    });
  }
  return next();
};

const tenantClaimNames = new Set([
  "municipalityId",
  "prefeituraId",
  "municipality_id",
  "prefeitura_id",
]);

function tenantClaimMatches(value: unknown, municipalityId: string): boolean {
  if (typeof value === "string") return value === municipalityId;
  if (Array.isArray(value))
    return (
      value.length > 0 &&
      value.every((candidate) => tenantClaimMatches(candidate, municipalityId))
    );
  return false;
}

function containsTenantClaimMismatch(
  value: unknown,
  municipalityId: string,
): boolean {
  if (typeof value !== "object" || value === null) return false;
  if (Array.isArray(value))
    return value.some((candidate) =>
      containsTenantClaimMismatch(candidate, municipalityId),
    );
  return Object.entries(value).some(([key, candidate]) =>
    tenantClaimNames.has(key)
      ? !tenantClaimMatches(candidate, municipalityId)
      : containsTenantClaimMismatch(candidate, municipalityId),
  );
}

/** Rejeita claims de tenant forjadas em query/body antes de executar handlers. */
export const tenantRequestScope: RequestHandler = (request, response, next) => {
  const principal = request.user;
  const isGlobalAdmin =
    principal?.isPlatformAdmin === true &&
    principal.role === "ADMIN" &&
    principal.authType === "LOCAL";
  const rawMunicipalityId = request.params.municipalityId;
  const routeMunicipalityId = Array.isArray(rawMunicipalityId)
    ? rawMunicipalityId[0]
    : rawMunicipalityId;
  const municipalityId = isGlobalAdmin
    ? routeMunicipalityId || principal.municipalityId
    : principal?.municipalityId;
  const tenantContext = request.tenantContext;
  if (
    !municipalityId ||
    !tenantContext ||
    tenantContext.prefeituraId !== municipalityId ||
    tenantContext.plataformaId !== principal?.platformId
  ) {
    auditTenantScopeDenied(request, "tenant_context_mismatch", 401);
    return response.status(401).json({
      error: {
        code: "TENANT_CONTEXT_INVALID",
        message: "A sessão não possui um escopo municipal válido.",
      },
    });
  }

  if (
    containsTenantClaimMismatch(request.query, municipalityId) ||
    containsTenantClaimMismatch(request.body, municipalityId)
  ) {
    auditTenantScopeDenied(request, "municipality_mismatch");
    return response.status(403).json({
      error: {
        code: "TENANT_SCOPE_FORBIDDEN",
        message: "O escopo solicitado não corresponde à sessão autenticada.",
      },
    });
  }
  return next();
};
