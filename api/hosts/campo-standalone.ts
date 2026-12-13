import {
  createInMemoryDependencies,
  type InMemoryDependenciesSeed,
} from "../backend/composition/api-dependencies";
import { buildApp } from "../server/fastify-app";
import { NoOpStockDeductionAdapter } from "../modules/campo";
import { composeHybridDependencies, type ModuleDriver } from "./hybrid-composition";
import { readModuleDriverModes } from "../server/module-driver-config";

/** Host demonstrativo Só Campo: território e execução de visitas, sem Lab/Estoque/Gestão. */
export function buildCampoStandaloneHost(
  seed: InMemoryDependenciesSeed = {},
  moduleDrivers: readonly ModuleDriver[] = [],
) {
  const modes = readModuleDriverModes();
  const dependencies = createInMemoryDependencies(seed, {
    stockDeduction: new NoOpStockDeductionAdapter(),
  });
  return buildApp(
    composeHybridDependencies(dependencies, moduleDrivers, modes),
    {
      enabledModules: ["TERRITORIOS", "CAMPO"],
      moduleModes: modes,
    },
  );
}
