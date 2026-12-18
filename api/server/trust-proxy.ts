type ProxyEnvironment = {
  TRUST_PROXY?: string;
  TRUST_PROXY_HOPS?: string;
  VERCEL?: string;
};

/** Número de proxies confiáveis entre o cliente e a API. */
export function resolveTrustedProxyHops(
  environment: ProxyEnvironment = process.env as ProxyEnvironment,
): number {
  const configuredHops = environment.TRUST_PROXY_HOPS?.trim();
  if (configuredHops) {
    const hops = Number(configuredHops);
    if (!Number.isSafeInteger(hops) || hops < 0)
      throw new Error(
        "TRUST_PROXY_HOPS deve ser um inteiro maior ou igual a zero.",
      );
    return hops;
  }

  const configuredTrust = environment.TRUST_PROXY?.trim().toLowerCase();
  if (configuredTrust === "true") return 1;
  if (configuredTrust === "false") return 0;
  if (configuredTrust) throw new Error("TRUST_PROXY deve ser true ou false.");
  return environment.VERCEL ? 1 : 0;
}
