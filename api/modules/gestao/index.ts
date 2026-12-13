import type { Express } from "express";
import type { ApiUseCases } from "../../backend/application/ports/inbound/api-use-cases";
import type { RouteUtilities } from "../../http-contracts";
import type { ApiRouteServices } from "../../http-contracts";
import { createApiRouteServices } from "./route-context";
import { registerRoutes as registerPlanningRoutes } from "./adapters/http/planning.routes";
import { registerRoutes as registerOccurrenceRoutes } from "./adapters/http/occurrences.routes";
import { registerRoutes as registerReportRoutes } from "./adapters/http/reports.routes";

export const gestaoModule = {
  codigo: "GESTAO",
  paths: [
    "/planejamento",
    "/ocorrencias",
    "/relatorios",
    "/priorizacao",
    "/diagnostico",
  ],
} as const;

export function registerGestaoModule(
  app: Express,
  apiDependencies: ApiUseCases,
  utilities: RouteUtilities,
  options: { enabled: boolean; occurrencesEnabled: boolean },
) {
  const dependencies: ApiRouteServices = createApiRouteServices(
    apiDependencies,
    utilities,
  );
  if (options.enabled) {
    registerPlanningRoutes(app, dependencies);
    registerReportRoutes(app, dependencies);
  }
  if (options.occurrencesEnabled) registerOccurrenceRoutes(app, dependencies);
}

export { createApiRouteServices } from "./route-context";

export { coveragePercentage } from "./domain/territorial-coverage";
export type { OperationalReadModelReader } from "./application/operational-read-model";
export { CallbackOperationalReadModel } from "./adapters/mock/callback-operational-read-model";
