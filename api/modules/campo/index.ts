import type { ApiRouteServices } from "../../http-contracts";
import type { ModuleHttpRegistrationContext } from "../../core/adapters/http/module-http-context";
import { registerRoutes } from "./adapters/http/routes";

export const campoModule = {
  codigo: "CAMPO",
  paths: ["/visitas", "/expedientes", "/retornos", "/sincronizacao"],
} as const;

export interface CampoOverrides {
  services: ApiRouteServices;
}

export function registerCampoModule(
  context: ModuleHttpRegistrationContext,
  overrides: CampoOverrides,
) {
  registerRoutes(context.app, overrides.services);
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
export * from "./application/ace-operations-repository";
export * from "./domain/visit";
export { createFieldRouteHelpers } from "./adapters/http/field-route-helpers";
