import "server-only";
import { connection } from "next/server";
import { cookies, headers as nextHeaders } from "next/headers";
import { resolveShortRequestId } from "@/app/shared/http/request-observability";

export class ApiServerFetchError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "ApiServerFetchError";
  }
}

const configuredBaseUrl = process.env.API_BASE_URL?.replace(/\/$/, "");
const deploymentBaseUrl = process.env.VERCEL_URL
  ? `https://${process.env.VERCEL_URL}`
  : undefined;
const configuredIsLocal =
  configuredBaseUrl?.startsWith("http://localhost") ||
  configuredBaseUrl?.startsWith("http://127.0.0.1");
const baseUrl =
  (process.env.VERCEL === "1" && configuredIsLocal
    ? deploymentBaseUrl
    : configuredBaseUrl) ??
  deploymentBaseUrl ??
  "http://localhost:4000";
async function token() {
  const cookieToken = (await cookies()).get("vigia_access_token")?.value;
  if (!cookieToken) throw new Error("Sessão ausente ou expirada");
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
  const accessToken = await token();
  const municipalityId = municipalityIdFromToken(accessToken);
  const claims = JSON.parse(
    Buffer.from(accessToken.split(".")[1]!, "base64url").toString("utf8"),
  ) as { role?: unknown };
  const role = typeof claims.role === "string" ? claims.role : "unknown";
  const scopedPath = pathForMunicipality(path, municipalityId);
  let requestId: string;
  try {
    requestId = resolveShortRequestId(
      (await nextHeaders()).get("x-request-id"),
    );
  } catch {
    requestId = resolveShortRequestId();
  }
  const outgoingHeaders = new Headers(options.headers);
  outgoingHeaders.set("Authorization", `Bearer ${accessToken}`);
  outgoingHeaders.set("X-Vigia-Origin", "next-bff");
  outgoingHeaders.set("X-Request-Id", requestId);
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
    throw new Error(
      `Não foi possível conectar à API em ${baseUrl}. Confira se o serviço está ativo e se API_BASE_URL aponta para ele.`,
      { cause },
    );
  }
  if (!response.ok) {
    const errorBody = (await response.json().catch(() => null)) as {
      error?: { message?: unknown } | string;
      message?: unknown;
    } | null;
    const errorMessage =
      (typeof errorBody?.error === "object" &&
      typeof errorBody.error.message === "string"
        ? errorBody.error.message
        : typeof errorBody?.error === "string"
          ? errorBody.error
          : typeof errorBody?.message === "string"
            ? errorBody.message
            : undefined) ?? `API retornou HTTP ${response.status}`;
    throw new ApiServerFetchError(errorMessage, response.status);
  }
  if (response.status === 204) return undefined as T;
  const body = (await response.json()) as { data: T };
  return body.data;
}
