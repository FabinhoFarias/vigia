import { NextResponse } from "next/server";
import { z } from "zod";
import { userRoles } from "@/app/api/contracts";
import {
  apiResponseHeaders,
  bffErrorResponse,
  callApi,
  normalizeApiErrorPayload,
} from "@/app/api/bff-client";

const roleSchema = z.object({ role: z.enum(userRoles) });

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return bffErrorResponse(request, 403, "FORBIDDEN", "Origem não autorizada");
  }

  const accessToken = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("vigia_access_token="))
    ?.slice("vigia_access_token=".length);
  if (!accessToken) {
    return bffErrorResponse(
      request,
      401,
      "UNAUTHENTICATED",
      "Sessão ausente ou expirada",
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return bffErrorResponse(request, 400, "BAD_REQUEST", "Requisição inválida");
  }
  const parsed = roleSchema.safeParse(body);
  if (!parsed.success) {
    return bffErrorResponse(request, 400, "ROLE_INVALID", "Perfil inválido");
  }

  try {
    const upstream = await callApi(request, "/v1/auth/switch-role", {
      method: "POST",
      headers: { Authorization: `Bearer ${decodeURIComponent(accessToken)}` },
      body: JSON.stringify(parsed.data),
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
      "API indisponível para trocar o perfil",
    );
  }
}
