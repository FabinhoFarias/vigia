import { buildApp } from "./server/fastify-app";
import {
  composeApiDependencies,
  type ApiPlugin,
} from "./backend/composition/api-plugin";
import type { ApiUseCases } from "./backend/application/ports/inbound/api-use-cases";

/** Raiz de composição: monta o adapter HTTP com os plugins escolhidos. */
export function createApiWithPlugins(
  plugins: readonly ApiPlugin[],
  overrides: Partial<ApiUseCases> = {},
) {
  return buildApp(composeApiDependencies(plugins, overrides));
}
