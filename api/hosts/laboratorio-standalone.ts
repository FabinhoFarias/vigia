import { createInMemoryDependencies } from "../backend/composition/api-dependencies";
import { buildApp } from "../server/fastify-app";

/** Host demonstrativo de laboratório, isolado das demais frentes HTTP. */
export function buildLaboratoryStandaloneHost() {
  return buildApp(createInMemoryDependencies(), {
    enabledModules: ["LABORATORIO"],
  });
}
