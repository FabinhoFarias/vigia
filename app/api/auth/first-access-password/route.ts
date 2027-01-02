import { NextResponse } from "next/server";
import { z } from "zod";
import {
  apiResponseHeaders,
  bffErrorResponse,
  callApi,
  normalizeApiErrorPayload,
  sessionTokenFromCookie,
} from "@/app/api/bff-client";

const schema = z.object({
  municipalityId: z.string().min(2).max(100),
  currentPassword: z.string().min(8).max(256),
  newPassword: z.string().min(12).max(256),
});

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin)
    return bffErrorResponse(request, 403, "FORBIDDEN", "Origem não autorizada");
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success)
    return bffErrorResponse(
      request,
      400,
      "FIRST_ACCESS_INPUT_INVALID",
      "A senha nova precisa ter ao menos 12 caracteres.",
    );
  const accessToken = sessionTokenFromCookie(request.headers.get("cookie"));
  if (!accessToken)
    return bffErrorResponse(
      request,
      401,
      "UNAUTHENTICATED",
      "Sessão ausente ou expirada. Entre novamente.",
    );
  try {
    const upstream = await callApi(
      request,
      `/v1/${encodeURIComponent(input.data.municipalityId)}/auth/first-access/password`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({
          currentPassword: input.data.currentPassword,
          newPassword: input.data.newPassword,
        }),
      },
    );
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
    const cookie = upstream.headers.get("set-cookie");
    if (cookie) response.headers.append("Set-Cookie", cookie);
    return response;
  } catch {
    return bffErrorResponse(
      request,
      503,
      "SERVICE_UNAVAILABLE",
      "API indisponível para trocar a senha.",
    );
  }
}
