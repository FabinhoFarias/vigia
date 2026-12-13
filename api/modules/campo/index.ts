import type { Express } from "express";
import type { ApiUseCases } from "../../backend/application/ports/inbound/api-use-cases";
import type { RouteUtilities } from "../../http-contracts";
import { createApiRouteServices } from "../gestao";
import { registerRoutes } from "./adapters/http/routes";

export const campoModule = {
  codigo: "CAMPO",
  paths: ["/visitas", "/expedientes", "/retornos", "/sincronizacao"],
} as const;

export function registerCampoModule(
  app: Express,
  dependencies: ApiUseCases,
  utilities: RouteUtilities,
) {
  registerRoutes(app, createApiRouteServices(dependencies, utilities));
}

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
