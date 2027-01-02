import { NextResponse } from "next/server";
import { resolveShortRequestId } from "@/app/shared/http/request-observability";
import { apiOrigin } from "@/app/api/api-origin";

export { apiOrigin };

const requestIds = new WeakMap<Request, string>();

function requestIdFor(request: Request) {
  const existing = requestIds.get(request);
  if (existing) return existing;
  const requestId = resolveShortRequestId(request.headers.get("x-request-id"));
  requestIds.set(request, requestId);
  return requestId;
}

export function apiRequestHeaders(request: Request, json = false) {
  const requestId = requestIdFor(request);
  const headers = new Headers({
    "X-Request-Id": requestId,
    "X-Vigia-Origin": "next-bff",
  });
  if (json) headers.set("Content-Type", "application/json");
  const cookie = request.headers.get("cookie");
  if (cookie) headers.set("Cookie", cookie);
  const authorization = request.headers.get("authorization");
  if (authorization) headers.set("Authorization", authorization);
  return headers;
}

function safeCorrelationId(value: string | null | undefined) {
  return value && /^[A-Za-z0-9._:-]{1,100}$/.test(value) ? value : undefined;
}

/** Forward only correlation metadata; upstream cache and internal headers stay private. */
export function apiResponseHeaders(
  request: Request,
  upstream?: Response,
  apiRequestId?: string,
) {
  const headers = new Headers({
    "Cache-Control": "private, no-store, max-age=0",
    Vary: "Authorization, Cookie, Host, X-Vigia-Instance-Host",
  });
  const upstreamId =
    safeCorrelationId(apiRequestId) ??
    safeCorrelationId(upstream?.headers.get("x-request-id"));
  const requestId = requestIdFor(request);
  if (requestId) headers.set("X-Request-Id", requestId);
  if (upstreamId) headers.set("X-API-Request-Id", upstreamId);
  const retryAfter = upstream?.headers.get("retry-after");
  if (retryAfter && /^\d{1,6}$/.test(retryAfter))
    headers.set("Retry-After", retryAfter);
  return headers;
}

export function bffErrorResponse(
  request: Request,
  status: number,
  code: string,
  message: string,
  apiRequestId?: string,
) {
  const safeCode = /^[A-Z0-9_.-]{1,80}$/.test(code) ? code : "REQUEST_FAILED";
  const headers = apiResponseHeaders(request, undefined, apiRequestId);
  const requestId = headers.get("X-Request-Id");
  const upstreamId = headers.get("X-API-Request-Id");
  return NextResponse.json(
    {
      error: {
        code: safeCode,
        message,
        ...(upstreamId
          ? { request_id: upstreamId }
          : requestId
            ? { request_id: requestId }
            : {}),
      },
    },
    { status, headers },
  );
}

const publicErrorByStatus: Record<number, { code: string; message: string }> = {
  400: { code: "BAD_REQUEST", message: "A solicitação está inválida." },
  401: { code: "UNAUTHENTICATED", message: "Entre novamente para continuar." },
  403: {
    code: "FORBIDDEN",
    message: "Você não tem permissão para esta operação.",
  },
  404: {
    code: "NOT_FOUND",
    message: "O recurso solicitado não foi encontrado.",
  },
  409: {
    code: "CONFLICT",
    message: "A operação conflita com os dados atuais.",
  },
  413: {
    code: "PAYLOAD_TOO_LARGE",
    message: "A solicitação ultrapassa o tamanho permitido.",
  },
  422: {
    code: "UNPROCESSABLE",
    message: "Os dados enviados não atendem às regras da operação.",
  },
  429: { code: "RATE_LIMITED", message: "Aguarde antes de tentar novamente." },
  503: {
    code: "SERVICE_UNAVAILABLE",
    message: "O serviço está temporariamente indisponível.",
  },
};

export function normalizeApiErrorPayload(
  payload: unknown,
  status: number,
  requestId?: string | null,
) {
  const candidate =
    typeof payload === "object" && payload !== null && "error" in payload
      ? (payload as { error?: unknown }).error
      : undefined;
  const details =
    typeof candidate === "object" && candidate !== null
      ? (candidate as {
          code?: unknown;
          message?: unknown;
          request_id?: unknown;
        })
      : undefined;
  const fallback = publicErrorByStatus[status] ?? {
    code: "REQUEST_FAILED",
    message: "A solicitação não pôde ser processada.",
  };
  const code =
    typeof details?.code === "string" &&
    /^[A-Z0-9_.-]{1,80}$/.test(details.code)
      ? details.code
      : fallback.code;
  const rawMessage =
    typeof details?.message === "string" ? details.message : undefined;
  const messageIsSafe = Boolean(
    rawMessage &&
      rawMessage.length <= 240 &&
      !/(?:postgres(?:ql)?:\/\/|DATABASE_URL|API_JWT_SECRET|Bearer\s+[A-Za-z0-9._-]+|eyJ[A-Za-z0-9_-]{20,}|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?:\d[.\-\s]*){11}|SQLSTATE|PrismaClient)/i.test(
        rawMessage,
      ),
  );
  const bodyRequestId = safeCorrelationId(
    details?.request_id as string | undefined,
  );
  const safeRequestId = bodyRequestId ?? safeCorrelationId(requestId);
  return {
    error: {
      code,
      message: messageIsSafe ? rawMessage : fallback.message,
      ...(safeRequestId ? { request_id: safeRequestId } : {}),
    },
  };
}

export function sessionTokenFromCookie(cookieHeader: string | null) {
  const rawToken = cookieHeader
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("vigia_access_token="))
    ?.slice("vigia_access_token=".length);
  if (!rawToken) return null;
  try {
    return decodeURIComponent(rawToken);
  } catch {
    return null;
  }
}

export async function callApi(
  request: Request,
  path: string,
  init: RequestInit,
) {
  const requestId = requestIdFor(request);
  const headers = apiRequestHeaders(request, init.body !== undefined);
  new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  headers.set("X-Request-Id", requestId);
  headers.set("X-Vigia-Origin", "next-bff");
  return fetch(`${apiOrigin()}${path}`, {
    ...init,
    cache: "no-store",
    headers,
  });
}
