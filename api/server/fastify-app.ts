import expressBridge from "@fastify/express";
import Fastify from "fastify";
import type { ApiUseCases } from "../backend/application/ports/inbound/api-use-cases";
import { createApi } from "./app";

/**
 * Borda Fastify da API. O bridge mantém as rotas Express existentes durante
 * a migração; casos de uso e repositórios seguem independentes do transporte.
 */
export async function buildApp(dependencies: ApiUseCases) {
  const trustProxyHops = Number(
    process.env.TRUST_PROXY_HOPS ?? (process.env.VERCEL ? 1 : 0),
  );
  const app = Fastify({
    trustProxy:
      trustProxyHops > 0 ? (_address, hop) => hop < trustProxyHops : false,
    logger: false,
  });
  await app.register(expressBridge);
  app.use(createApi(dependencies));
  return app;
}
