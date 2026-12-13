import type { Express } from "express";
import type { ApiUseCases } from "../../backend/application/ports/inbound/api-use-cases";
import type { RouteUtilities } from "../../http-contracts";
import { createApiRouteServices } from "../gestao";
import { registerRoutes } from "./adapters/http/routes";

export const estoqueModule = {
  codigo: "ESTOQUE",
  paths: ["/estoque", "/estoque/movimentacoes"],
} as const;

export function registerEstoqueModule(
  app: Express,
  dependencies: ApiUseCases,
  utilities: RouteUtilities,
) {
  registerRoutes(app, createApiRouteServices(dependencies, utilities));
}

export type { StockProduct } from "./domain/stock-product";
export { saldoAposAplicacao } from "./domain/stock-product";
export type { StockReader } from "./application/stock-reader";
export { RelationalMockStockReader } from "./adapters/mock/relational-stock-reader";
