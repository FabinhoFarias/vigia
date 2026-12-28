import { NextResponse } from "next/server";
import { z } from "zod";
import { callApi, sessionTokenFromCookie } from "@/app/api/bff-client";

const schema = z.object({
  municipalityId: z.string().min(2).max(100),
  currentPassword: z.string().min(8).max(256),
  newPassword: z.string().min(12).max(256),
});

export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin)
    return NextResponse.json(
      { error: "Origem não autorizada" },
      { status: 403 },
    );
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success)
    return NextResponse.json(
      { error: "A senha nova precisa ter ao menos 12 caracteres." },
      { status: 400 },
    );
  const accessToken = sessionTokenFromCookie(request.headers.get("cookie"));
  if (!accessToken)
    return NextResponse.json(
      { error: "Sessão ausente ou expirada. Entre novamente." },
      { status: 401, headers: { "Cache-Control": "no-store" } },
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
    const response = NextResponse.json(payload, {
      status: upstream.status,
      headers: { "Cache-Control": "no-store" },
    });
    const cookie = upstream.headers.get("set-cookie");
    if (cookie) response.headers.append("Set-Cookie", cookie);
    return response;
  } catch {
    return NextResponse.json(
      { error: "API indisponível para trocar a senha." },
      { status: 503 },
    );
  }
}
