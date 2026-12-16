export type FrontendRequestKind = "BFF" | "ACTION" | "RSC" | "PAGE";

export function classifyFrontendRequest(input: {
  pathname: string;
  searchParams?: URLSearchParams;
  hasNextAction?: boolean;
  rscHeader?: string | null;
}): FrontendRequestKind {
  if (input.pathname.startsWith("/api/")) return "BFF";
  if (input.hasNextAction) return "ACTION";
  if (input.searchParams?.has("_rsc") || input.rscHeader === "1") return "RSC";
  return "PAGE";
}

export function createShortRequestId() {
  const bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(
    "",
  );
}

export function resolveShortRequestId(candidate?: string | null) {
  return candidate && /^[A-Za-z0-9_-]{8}$/.test(candidate)
    ? candidate
    : createShortRequestId();
}

const sensitiveQueryParameter =
  /token|senha|password|cpf|nome|email|secret|authorization|key|redirect|callback/i;

/** Preserva parâmetros operacionais e oculta valores que podem ser pessoais ou credenciais. */
export function safeFrontendRequestTarget(url: URL) {
  const search = new URLSearchParams(url.searchParams);
  for (const key of search.keys())
    if (sensitiveQueryParameter.test(key)) search.set(key, "[redacted]");
  const query = search.toString();
  return `${url.pathname}${query ? `?${query}` : ""}`;
}

const staticFileExtension =
  /\.(?:avif|css|eot|gif|ico|jpeg|jpg|js|map|mp3|mp4|pdf|png|svg|ttf|txt|webmanifest|webm|webp|woff2?|xml)$/i;

export function shouldSkipFrontendLog(pathname: string) {
  return (
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    (!pathname.startsWith("/api/") && staticFileExtension.test(pathname))
  );
}
