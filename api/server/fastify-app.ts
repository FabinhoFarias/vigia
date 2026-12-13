import expressBridge from "@fastify/express";
import Fastify from "fastify";
import type { ApiUseCases } from "../backend/application/ports/inbound/api-use-cases";
import { createApi } from "./app";
import type { ApiHostOptions } from "./app";

/**
 * Borda Fastify da API. O bridge mantém as rotas Express existentes durante
 * a migração; casos de uso e repositórios seguem independentes do transporte.
 */
export async function buildApp(
  dependencies: ApiUseCases,
  options: ApiHostOptions = {},
) {
  const trustProxyHops = Number(
    process.env.TRUST_PROXY_HOPS ?? (process.env.VERCEL ? 1 : 0),
  );
  const app = Fastify({
    trustProxy:
      trustProxyHops > 0 ? (_address, hop) => hop < trustProxyHops : false,
    logger: false,
  });
  // @fastify/express copia os métodos do protótipo do request durante
  // `inject`; a versão atual lê o alias legado `connection` nesse processo.
  // Declare o alias explicitamente a partir da API vigente do Node para que
  // a ponte não acione o getter obsoleto de IncomingMessage.
  app.addHook("onRequest", (request, _reply, done) => {
    if (!Object.hasOwn(request.raw, "connection")) {
      Object.defineProperty(request.raw, "connection", {
        configurable: true,
        enumerable: false,
        get: () => request.raw.socket,
      });
    }
    done();
  });
  await app.register(expressBridge);
  app.use(createApi(dependencies, options));
  return app;
}
