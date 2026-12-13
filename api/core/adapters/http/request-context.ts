import crypto from "node:crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "zod";
import { createTenantContext } from "../../domain/tenant-context";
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
  try {
    request.tenantContext = createTenantContext({
      plataformaId: principal.platformId,
      prefeituraId: principal.municipalityId,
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
