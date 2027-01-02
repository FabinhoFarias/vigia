import { NextResponse } from "next/server";
import { z } from "zod";
import {
  apiResponseHeaders,
  bffErrorResponse,
  callApi,
  normalizeApiErrorPayload,
  sessionTokenFromCookie,
} from "@/app/api/bff-client";

const schema = z
  .object({
    name: z.string().trim().min(2).max(120),
    currentPassword: z.string().min(8).max(256).optional(),
    newPassword: z.string().min(12).max(256).optional(),
    avatarReference: z.string().max(2048).url().nullable().optional(),
  })
  .strict();

function activeMunicipalityId(accessToken: string) {
  const payload = accessToken.split(".")[1];
  if (!payload) return null;
  try {
    const claims = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as { municipalityId?: unknown };
    return typeof claims.municipalityId === "string" &&
      /^[A-Za-z0-9-]{1,100}$/.test(claims.municipalityId)
      ? claims.municipalityId
      : null;
  } catch {
    return null;
  }
}

export async function PATCH(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin)
    return bffErrorResponse(
      request,
      403,
      "FORBIDDEN",
      "Origem não autorizada.",
    );

  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success)
    return bffErrorResponse(
      request,
      400,
      "PROFILE_INPUT_INVALID",
      "Confira o nome e os campos de senha.",
    );

  const accessToken = sessionTokenFromCookie(request.headers.get("cookie"));
  if (!accessToken)
    return bffErrorResponse(
      request,
      401,
      "UNAUTHENTICATED",
      "Sessão ausente ou expirada. Entre novamente.",
    );
  const municipalityId = activeMunicipalityId(accessToken);
  if (!municipalityId)
    return bffErrorResponse(
      request,
      401,
      "UNAUTHENTICATED",
      "Sessão inválida ou expirada. Entre novamente.",
    );

  try {
    const upstream = await callApi(
      request,
      `/v1/${encodeURIComponent(municipalityId)}/auth/profile`,
      {
        method: "PATCH",
        headers: { Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify(input.data),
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
      "API indisponível para atualizar o perfil.",
    );
  }
}
