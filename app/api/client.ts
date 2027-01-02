import "server-only";
import { connection } from "next/server";
import { cookies, headers as nextHeaders } from "next/headers";
import { resolveShortRequestId } from "@/app/shared/http/request-observability";
import { apiOrigin } from "@/app/api/api-origin";

export class ApiServerFetchError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly requestId?: string,
    readonly apiRequestId?: string,
    readonly diagnosticCode?: string,
  ) {
    super(message);
    this.name = "ApiServerFetchError";
  }
}

function safeDiagnosticCode(value: unknown): string | undefined {
  return typeof value === "string" && /^[A-Z0-9_.-]{1,80}$/.test(value)
    ? value
    : undefined;
}

function safeCorrelationId(value: unknown): string | undefined {
  return typeof value === "string" && /^[A-Za-z0-9._:-]{1,100}$/.test(value)
    ? value
    : undefined;
}

function routeCategory(path: string): string {
  if (path.includes("/auth/me")) return "auth_me";
  if (path.includes("/planejamento/ciclos")) return "planning_cycles";
  if (path.includes("/contexto-municipal")) return "municipal_context";
  if (path.includes("/cobertura")) return "dashboard_coverage";
  return "api_resource";
}

async function token(requestId: string) {
  const cookieToken = (await cookies()).get("vigia_access_token")?.value;
  if (!cookieToken) {
    console.warn(
      JSON.stringify({
        event: "bff_session_missing",
        requestId,
        outcome: "denied",
        status: 401,
      }),
    );
    throw new ApiServerFetchError("Sessão ausente ou expirada", 401, requestId);
  }
  return cookieToken;
}

function municipalityIdFromToken(accessToken: string) {
  const payload = accessToken.split(".")[1];
  if (!payload) throw new Error("Token de acesso inválido");
  const claims = JSON.parse(
    Buffer.from(payload, "base64url").toString("utf8"),
  ) as { municipalityId?: unknown; role?: unknown };
  if (typeof claims.municipalityId !== "string" || !claims.municipalityId) {
    throw new Error("Token sem prefeitura associada");
  }
  return claims.municipalityId;
}

function pathForMunicipality(path: string, municipalityId: string) {
  if (!path.startsWith("/v1/")) {
    throw new Error("Rotas protegidas da API devem começar com /v1/");
  }
  if (path === "/v1/auth/login") return path;
  return path.replace(
    /^\/v1(?=\/)/,
    `/v1/${encodeURIComponent(municipalityId)}`,
  );
}

export async function apiServerFetch<T>(
  path: string,
  options: RequestInit = {},
  _role?: string,
): Promise<T> {
  // Mantido temporariamente para compatibilidade com chamadas antigas;
  // o papel efetivo sempre vem da sessão assinada, nunca deste argumento.
  void _role;
  // cacheComponents exige uma marcação explícita antes de dados dependentes
  // de tempo, autenticação ou rede.
  await connection();
  let requestId: string;
  try {
    requestId = resolveShortRequestId(
      (await nextHeaders()).get("x-request-id"),
    );
  } catch {
    requestId = resolveShortRequestId();
  }
  const category = routeCategory(path);
  const accessToken = await token(requestId);
  let municipalityId: string;
  let role: string;
  try {
    municipalityId = municipalityIdFromToken(accessToken);
    const claims = JSON.parse(
      Buffer.from(accessToken.split(".")[1]!, "base64url").toString("utf8"),
    ) as { role?: unknown };
    role = typeof claims.role === "string" ? claims.role : "unknown";
  } catch {
    console.warn(
      JSON.stringify({
        event: "bff_session_claims_invalid",
        requestId,
        route: category,
        outcome: "denied",
        status: 401,
      }),
    );
    throw new ApiServerFetchError(
      "Sessão inválida ou expirada",
      401,
      requestId,
    );
  }
  const scopedPath = pathForMunicipality(path, municipalityId);
  const baseUrl = apiOrigin();
  const outgoingHeaders = new Headers(options.headers);
  outgoingHeaders.set("Authorization", `Bearer ${accessToken}`);
  outgoingHeaders.set("X-Vigia-Origin", "next-bff");
  outgoingHeaders.set("X-Request-Id", requestId);
  const incomingHeaders = await nextHeaders();
  const instanceHost =
    incomingHeaders.get("x-forwarded-host")?.split(",", 1)[0]?.trim() ||
    incomingHeaders.get("host");
  if (instanceHost && /^[a-z0-9.[\]:-]{1,253}$/i.test(instanceHost))
    outgoingHeaders.set("X-Vigia-Instance-Host", instanceHost.toLowerCase());
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${scopedPath}`, {
      ...options,
      // Leituras selecionadas podem optar pelo Data Cache. O token completo
      // permanece no cache key do fetch; tags também carregam tenant e perfil.
      cache: options.cache ?? "no-store",
      ...(options.cache === "force-cache"
        ? {
            next: {
              ...options.next,
              tags: [
                ...(options.next?.tags ?? []),
                `vigia:${municipalityId}`,
                `vigia:${municipalityId}:role:${role}`,
              ],
            },
          }
        : {}),
      headers: outgoingHeaders,
    });
  } catch (cause) {
    const causeCode =
      typeof cause === "object" && cause !== null && "code" in cause
        ? safeDiagnosticCode((cause as { code?: unknown }).code)
        : undefined;
    console.error(
      JSON.stringify({
        event: "bff_api_transport_failed",
        requestId,
        route: category,
        method: options.method ?? "GET",
        outcome: "unavailable",
        diagnosticCode: causeCode,
      }),
    );
    throw new Error("Não foi possível conectar à API. Tente novamente.", {
      cause,
    });
  }
  const apiRequestId = safeCorrelationId(response.headers.get("x-request-id"));
  if (
    response.ok &&
    ["auth_me", "planning_cycles", "dashboard_coverage"].includes(category)
  ) {
    console.info(
      JSON.stringify({
        event: "bff_api_response_ok",
        requestId,
        apiRequestId,
        route: category,
        method: options.method ?? "GET",
        status: response.status,
      }),
    );
  }
  if (!response.ok) {
    const errorBody = (await response.json().catch(() => null)) as {
      error?: { message?: unknown } | string;
      message?: unknown;
    } | null;
    const diagnosticCode = safeDiagnosticCode(
      typeof errorBody?.error === "object" && errorBody.error !== null
        ? (errorBody.error as { code?: unknown }).code
        : undefined,
    );
    const responseApiRequestId = safeCorrelationId(
      apiRequestId ??
        (typeof errorBody?.error === "object" && errorBody.error !== null
          ? (errorBody.error as { request_id?: unknown }).request_id
          : undefined),
    );
    console.error(
      JSON.stringify({
        event: "bff_api_response_failed",
        requestId,
        apiRequestId: responseApiRequestId,
        route: category,
        method: options.method ?? "GET",
        status: response.status,
        diagnosticCode,
      }),
    );
    const errorMessage =
      (typeof errorBody?.error === "object" &&
      typeof errorBody.error.message === "string"
        ? errorBody.error.message
        : typeof errorBody?.error === "string"
          ? errorBody.error
          : typeof errorBody?.message === "string"
            ? errorBody.message
            : undefined) ?? `API retornou HTTP ${response.status}`;
    throw new ApiServerFetchError(
      errorMessage,
      response.status,
      requestId,
      responseApiRequestId,
      diagnosticCode,
    );
  }
  if (response.status === 204) return undefined as T;
  const body = (await response.json()) as { data: T };
  return body.data;
}
