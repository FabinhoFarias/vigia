import { NextResponse, type NextRequest } from "next/server";
import {
  classifyFrontendRequest,
  resolveShortRequestId,
  safeFrontendRequestTarget,
  shouldSkipFrontendLog,
} from "@/app/shared/http/request-observability";

const protectedPathPrefixes = [
  "/painel",
  "/visitas",
  "/usuarios",
  "/conferencia-territorial",
  "/laboratorio",
  "/planejamento",
  "/digitacao-relatorios",
  "/digitacao-fichas",
  "/relatorios-conferencia",
  "/estoque",
  "/saneamento",
  "/mapas",
  "/hotspots",
  "/priorizacao-territorial",
  "/diagnostico",
  "/ingestao",
  "/simulacao",
  "/configuracao-municipal",
  "/atividades-do-ciclo",
];

function isProtectedPath(pathname: string) {
  return protectedPathPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;
  const requestHeaders = new Headers(request.headers);
  let requestId = requestHeaders.get("x-request-id");

  if (!shouldSkipFrontendLog(pathname)) {
    requestId = resolveShortRequestId(requestId);
    requestHeaders.set("x-request-id", requestId);
    const kind = classifyFrontendRequest({
      pathname,
      searchParams,
      hasNextAction: requestHeaders.has("next-action"),
      rscHeader: requestHeaders.get("rsc"),
    });
    console.info(
      `[FRONT:${kind}] [req=${requestId}] ${request.method} ${safeFrontendRequestTarget(request.nextUrl)}`,
    );
  }

  let response: NextResponse;
  const sessionToken = request.cookies.get("vigia_access_token")?.value;
  if (isProtectedPath(pathname) && !sessionToken) {
    const login = new URL("/login", request.url);
    login.searchParams.set("redirect", `${pathname}${request.nextUrl.search}`);
    login.searchParams.set("sessao", "necessaria");
    response = NextResponse.redirect(login);
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
  } else {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }

  if (requestId) response.headers.set("x-request-id", requestId);
  return response;
}

export const config = {
  matcher: ["/((?!_next/|favicon\\.ico$).*)"],
};
