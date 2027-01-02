import { NextResponse } from "next/server";
import { z } from "zod";
import { callApi, sessionTokenFromCookie } from "@/app/api/bff-client";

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
    return NextResponse.json(
      { error: "Origem não autorizada." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );

  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success)
    return NextResponse.json(
      { error: "Confira o nome e os campos de senha." },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );

  const accessToken = sessionTokenFromCookie(request.headers.get("cookie"));
  if (!accessToken)
    return NextResponse.json(
      { error: "Sessão ausente ou expirada. Entre novamente." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  const municipalityId = activeMunicipalityId(accessToken);
  if (!municipalityId)
    return NextResponse.json(
      { error: "Sessão inválida ou expirada. Entre novamente." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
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
    const response = NextResponse.json(payload, {
      status: upstream.status,
      headers: { "Cache-Control": "no-store" },
    });
    const cookie = upstream.headers.get("set-cookie");
    if (cookie) response.headers.append("Set-Cookie", cookie);
    return response;
  } catch {
    return NextResponse.json(
      { error: "API indisponível para atualizar o perfil." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
