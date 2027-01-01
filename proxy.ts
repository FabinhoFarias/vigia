import { NextResponse, type NextRequest } from "next/server";
import {
  classifyFrontendRequest,
  resolveShortRequestId,
  safeFrontendRequestTarget,
  shouldSkipFrontendLog,
} from "@/app/shared/http/request-observability";
import { sessionTokenIsExpired } from "@/app/shared/identidade/session-token";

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
  const sessionExpired = Boolean(
    sessionToken && sessionTokenIsExpired(sessionToken),
  );
  const hasSession = Boolean(sessionToken) && !sessionExpired;
  if (isProtectedPath(pathname) && (!hasSession || sessionExpired)) {
    const login = new URL("/login", request.url);
    login.searchParams.set("redirect", `${pathname}${request.nextUrl.search}`);
    login.searchParams.set(
      "sessao",
      sessionExpired ? "expirada" : "necessaria",
    );
    response = NextResponse.redirect(login);
    response.headers.set("Cache-Control", "private, no-store, max-age=0");
    if (sessionExpired) {
      response.cookies.set("vigia_access_token", "", {
        httpOnly: true,
        secure: request.nextUrl.protocol === "https:",
        sameSite: "lax",
        maxAge: 0,
        expires: new Date(0),
        path: "/",
      });
    }
  } else {
    response = NextResponse.next({ request: { headers: requestHeaders } });
  }

  if (requestId) response.headers.set("x-request-id", requestId);
  return response;
}

export const config = {
  matcher: ["/((?!_next/|favicon\\.ico$).*)"],
};
