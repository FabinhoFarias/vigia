import { createInMemoryDependencies } from "./api-dependencies";
import { buildApp } from "../server/fastify-app";
import {
  composeHybridDependencies,
  type ModuleDriver,
} from "./hybrid-composition";
import { readModuleDriverModes } from "../server/module-driver-config";

/** Host demonstrativo de laboratório, isolado das demais frentes HTTP. */
export function buildLaboratoryStandaloneHost(
  moduleDrivers: readonly ModuleDriver[] = [],
) {
  const modes = readModuleDriverModes();
  return buildApp(
    composeHybridDependencies(
      createInMemoryDependencies(),
      moduleDrivers,
      modes,
    ),
    { enabledModules: ["LABORATORIO"], moduleModes: modes },
  );
}
