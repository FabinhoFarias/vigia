import { NextResponse } from "next/server";
import { z } from "zod";
import { callApi } from "@/app/api/bff-client";

const loginSchema = z.object({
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
  municipalityId: z.string().min(2).max(100).optional(),
});

function sameOrigin(request: Request) {
  const origin = request.headers.get("origin");
  return Boolean(origin && origin === new URL(request.url).origin);
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) {
    return NextResponse.json(
      { error: "Origem não autorizada" },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Requisição inválida" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Credenciais inválidas" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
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
          ? {
              email: parsed.data.email,
              password: parsed.data.password,
              ...(parsed.data.municipalityId
                ? { municipalityId: parsed.data.municipalityId }
                : {}),
            }
          : parsed.data,
      ),
      headers: {
        "X-Vigia-Instance-Host": new URL(request.url).host,
      },
    });
    const payload = await upstream.json().catch(() => ({}));
    const response = NextResponse.json(payload, {
      status: upstream.status,
      headers: { "Cache-Control": "no-store" },
    });
    const sessionCookie = upstream.headers.get("set-cookie");
    if (sessionCookie) response.headers.append("Set-Cookie", sessionCookie);
    return response;
  } catch {
    return NextResponse.json(
      { error: "API indisponível para autenticar a sessão" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
