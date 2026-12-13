import {
  createInMemoryDependencies,
  type InMemoryDependenciesSeed,
} from "../backend/composition/api-dependencies";
import { buildApp } from "../server/fastify-app";
import { NoOpStockDeductionAdapter } from "../modules/campo/adapters/mock/noop-stock-deduction-adapter";

/** Host demonstrativo Só Campo: território e execução de visitas, sem Lab/Estoque/Gestão. */
export function buildCampoStandaloneHost(seed: InMemoryDependenciesSeed = {}) {
  return buildApp(
    createInMemoryDependencies(seed, {
      stockDeduction: new NoOpStockDeductionAdapter(),
    }),
    {
      enabledModules: ["TERRITORIOS", "CAMPO"],
    },
  );
}
