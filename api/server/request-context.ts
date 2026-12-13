import crypto from "node:crypto";
import type { NextFunction, Request, RequestHandler, Response } from "express";
import { z } from "zod";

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
      return json({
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
      return json({ message, ...body });
    }

    return json(body);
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

export function apiErrorHandler(
  error: unknown,
  _request: Request,
  response: Response,
  _next: NextFunction,
) {
  void _next;
  const errorRecord =
    typeof error === "object" && error !== null
      ? (error as { status?: unknown; statusCode?: unknown; code?: unknown })
      : undefined;
  const status = Number(errorRecord?.status ?? errorRecord?.statusCode ?? 500);
  const isClientError = status >= 400 && status < 500;
  const errorCode =
    typeof errorRecord?.code === "string"
      ? errorRecord.code
      : status === 413
        ? "PAYLOAD_TOO_LARGE"
        : isClientError
          ? (codigoPorStatus[status] ?? "REQUEST_FAILED")
          : "INTERNAL_ERROR";
  const message =
    status === 400
      ? "O corpo da solicitação está inválido. Confira o JSON enviado e tente novamente."
      : status === 413
        ? "O corpo da solicitação ultrapassa o tamanho permitido. Reduza os dados enviados e tente novamente."
        : isClientError && error instanceof Error
          ? error.message
          : "Ocorreu um erro interno ao processar a solicitação. Tente novamente mais tarde.";
  return response.status(isClientError ? status : 500).json({
    error: {
      code: errorCode,
      message,
    },
  });
}
