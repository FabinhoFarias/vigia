import { NextResponse } from "next/server";
import { apiResponseHeaders, callApi } from "@/app/api/bff-client";

function cookieValue(cookieHeader: string | null, name: string) {
  const pair = cookieHeader
    ?.split(";")
    .map((item) => item.trim())
    .find((item) => item.startsWith(`${name}=`));
  return pair ? decodeURIComponent(pair.slice(name.length + 1)) : undefined;
}

function municipalityFromToken(token: string) {
  try {
    const payload = token.split(".")[1];
    const claims = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as {
      municipalityId?: unknown;
    };
    return typeof claims.municipalityId === "string"
      ? claims.municipalityId
      : undefined;
  } catch {
    return undefined;
  }
}

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) {
    return NextResponse.json(
      { error: "Origem não autorizada" },
      { status: 403 },
    );
  }
  const accessToken = cookieValue(
    request.headers.get("cookie"),
    "vigia_access_token",
  );
  const municipalityId = accessToken
    ? municipalityFromToken(accessToken)
    : undefined;
  // Revogação best-effort na API antes de apagar a sessão local. O cookie é
  // apagado mesmo se a API estiver indisponível; nessa situação o JWT expira
  // naturalmente em até 30 minutos.
  let upstream: Response | undefined;
  if (accessToken && municipalityId) {
    try {
      upstream = await callApi(
        request,
        `/v1/${encodeURIComponent(municipalityId)}/auth/logout`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
        },
      );
    } catch (error) {
      console.warn("[security] bff_logout_api_unavailable", {
        requestId: apiResponseHeaders(request).get("x-request-id"),
        reason: error instanceof Error ? error.name : "unknown",
      });
    }
  }
  const response = new NextResponse(null, {
    status: 204,
    headers: apiResponseHeaders(request, upstream),
  });
  response.cookies.set("vigia_access_token", "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 0,
    path: "/",
  });
  return response;
}
