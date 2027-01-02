import { NextResponse } from "next/server";
import { z } from "zod";
import {
  apiResponseHeaders,
  bffErrorResponse,
  callApi,
  normalizeApiErrorPayload,
} from "@/app/api/bff-client";

const loginSchema = z
  .object({
    email: z.string().email().max(254),
    password: z.string().min(8).max(256),
    role: z
      .enum([
        "ADMIN",
        "GESTOR",
        "AGENTE_CAMPO",
        "LABORATORISTA",
        "DIGITADOR",
        "EPIDEMIOLOGISTA",
        "PROFISSIONAL_APS",
      ])
      .optional(),
  })
  .strict();

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return Boolean(origin && origin === new URL(request.url).origin);
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return bffErrorResponse(request, 403, "FORBIDDEN", "Origem não autorizada");
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return bffErrorResponse(request, 400, "BAD_REQUEST", "Requisição inválida");
  }
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return bffErrorResponse(
      request,
      400,
      "AUTH_INPUT_INVALID",
      "Credenciais inválidas",
    );
  }

  try {
    const hasDatabaseConfiguration = Boolean(
      process.env.POSTGRES_PRISMA_URL ||
        process.env.POSTGRES_URL ||
        process.env.DATABASE_URL ||
        process.env.POSTGRES_URL_NON_POOLING,
    );
    const usesPersistedIdentity =
      hasDatabaseConfiguration &&
      process.env.NODE_ENV !== "test" &&
      process.env.E2E_LOCAL_TESTS !== "true";
    const upstream = await callApi(request, "/v1/auth/login", {
      method: "POST",
      body: JSON.stringify(
        usesPersistedIdentity
          ? { email: parsed.data.email, password: parsed.data.password }
          : parsed.data,
      ),
      headers: {
        "X-Vigia-Instance-Host": new URL(request.url).host,
      },
    });
    const payload = await upstream.json().catch(() => ({}));
    const response = NextResponse.json(
      upstream.ok
        ? payload
        : normalizeApiErrorPayload(
            payload,
            upstream.status,
            upstream.headers.get("x-request-id"),
          ),
      {
        status: upstream.status,
        headers: apiResponseHeaders(request, upstream),
      },
    );
    const sessionCookie = upstream.headers.get("set-cookie");
    if (sessionCookie) response.headers.append("Set-Cookie", sessionCookie);
    return response;
  } catch {
    return bffErrorResponse(
      request,
      503,
      "SERVICE_UNAVAILABLE",
      "API indisponível para autenticar a sessão",
    );
  }
}
