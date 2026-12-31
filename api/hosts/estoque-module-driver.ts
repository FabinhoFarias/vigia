import type { ModuleDriver } from "./hybrid-composition";
import { PrismaStockRepository } from "../database/prisma-adapters/prisma-stock-repository";
import { StockOperationsUseCases } from "../modules/estoque/application/stock-operations";
import type { StockRepository } from "../modules/estoque/application/stock-repository";

/** Fornece operações de estoque atendidas pelo PostgreSQL no modo real. */
export function createEstoqueModuleDriver(
  repository: StockRepository = new PrismaStockRepository(),
): ModuleDriver {
  return {
    module: "ESTOQUE",
    createDependencies: () => ({
      inventoryOperations: new StockOperationsUseCases(repository),
      stockProductReader: repository,
    }),
  };
}
