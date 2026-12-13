import type { ApiRouteServices } from "../../http-contracts";
import type { ModuleHttpRegistrationContext } from "../../core/adapters/http/module-http-context";
import { registerRoutes } from "./adapters/http/routes";

export const estoqueModule = {
  codigo: "ESTOQUE",
  paths: ["/estoque", "/estoque/movimentacoes"],
} as const;

export interface EstoqueOverrides {
  services: ApiRouteServices;
}

export function registerEstoqueModule(
  context: ModuleHttpRegistrationContext,
  overrides: EstoqueOverrides,
) {
  registerRoutes(context.app, overrides.services);
}

export type { StockProduct } from "./domain/stock-product";
export { saldoAposAplicacao } from "./domain/stock-product";
export type { StockReader } from "./application/stock-reader";
export { RelationalMockStockReader } from "./adapters/mock/relational-stock-reader";
export { StockProduct as OperationalStockProduct } from "./domain/operational-stock-product";
export type {
  StockProductRecord,
  StockMovementKind,
  StockMovementResult,
} from "./domain/operational-stock-product";
export * from "./application/municipal-catalog-repository";
