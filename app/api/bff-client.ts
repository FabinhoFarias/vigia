import { resolveShortRequestId } from "@/app/shared/http/request-observability";
import { apiOrigin } from "@/app/api/api-origin";

export { apiOrigin };

export function apiRequestHeaders(request: Request, json = false) {
  const requestId = resolveShortRequestId(request.headers.get("x-request-id"));
  const headers = new Headers({
    "X-Request-Id": requestId,
    "X-Vigia-Origin": "next-bff",
  });
  if (json) headers.set("Content-Type", "application/json");
  const cookie = request.headers.get("cookie");
  if (cookie) headers.set("Cookie", cookie);
  const authorization = request.headers.get("authorization");
  if (authorization) headers.set("Authorization", authorization);
  return headers;
}

export function sessionTokenFromCookie(cookieHeader: string | null) {
  const rawToken = cookieHeader
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("vigia_access_token="))
    ?.slice("vigia_access_token=".length);
  if (!rawToken) return null;
  try {
    return decodeURIComponent(rawToken);
  } catch {
    return null;
  }
}

export async function callApi(
  request: Request,
  path: string,
  init: RequestInit,
) {
  const requestId = resolveShortRequestId(request.headers.get("x-request-id"));
  const headers = apiRequestHeaders(request, init.body !== undefined);
  new Headers(init.headers).forEach((value, key) => headers.set(key, value));
  headers.set("X-Request-Id", requestId);
  headers.set("X-Vigia-Origin", "next-bff");
  return fetch(`${apiOrigin()}${path}`, {
    ...init,
    cache: "no-store",
    headers,
  });
}
