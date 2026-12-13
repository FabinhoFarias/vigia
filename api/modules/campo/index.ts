export const campoModule = {
  codigo: "CAMPO",
  paths: ["/visitas", "/expedientes", "/retornos", "/sincronizacao"],
} as const;

export { registerRoutes as registerHttpRoutes } from "./adapters/http/routes";

export type { FieldVisit, FieldVisitOutcome } from "./domain/field-visit";
export type { VisitWriter } from "./application/visit-writer";
export type {
  DoseMinistrada,
  StockDeductionPort,
} from "./application/stock-deduction-port";
export { ConfiguredStockDeductionAdapter } from "./adapters/mock/configured-stock-deduction-adapter";
export { InternalStockDeductionAdapter } from "./adapters/mock/internal-stock-deduction-adapter";
export { NoOpStockDeductionAdapter } from "./adapters/mock/noop-stock-deduction-adapter";
export { OutboxWebhookStockAdapter } from "./adapters/mock/outbox-webhook-stock-adapter";
