export const estoqueModule = {
  codigo: "ESTOQUE",
  paths: ["/estoque", "/estoque/movimentacoes"],
} as const;

export { registerRoutes as registerHttpRoutes } from "./adapters/http/routes";

export type { StockProduct } from "./domain/stock-product";
export { saldoAposAplicacao } from "./domain/stock-product";
export type { StockReader } from "./application/stock-reader";
export { RelationalMockStockReader } from "./adapters/mock/relational-stock-reader";
