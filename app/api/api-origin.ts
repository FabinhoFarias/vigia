/** Origem server-side da API. Deve ser configurada no runtime do Next.js. */
export function apiOrigin() {
  const configured = process.env.API_BASE_URL?.trim().replace(/\/$/, "");
  if (!configured)
    throw new Error("API_BASE_URL precisa apontar para a API do VIGIA+.");

  let parsed: URL;
  try {
    parsed = new URL(configured);
  } catch {
    throw new Error("API_BASE_URL deve ser uma URL HTTP ou HTTPS válida.");
  }
  if (
    !["http:", "https:"].includes(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash
  )
    throw new Error(
      "API_BASE_URL deve conter somente a origem HTTP(S) da API.",
    );
  if (process.env.NODE_ENV === "production" && parsed.protocol !== "https:")
    throw new Error("API_BASE_URL deve usar HTTPS em produção.");
  return configured;
}
