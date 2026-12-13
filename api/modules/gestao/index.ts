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

export { registerRoutes as registerPlanningHttpRoutes } from "./adapters/http/planning.routes";
export { registerRoutes as registerOccurrenceHttpRoutes } from "./adapters/http/occurrences.routes";
export { registerRoutes as registerReportHttpRoutes } from "./adapters/http/reports.routes";

export { coveragePercentage } from "./domain/territorial-coverage";
export type { OperationalReadModelReader } from "./application/operational-read-model";
export { CallbackOperationalReadModel } from "./adapters/mock/callback-operational-read-model";
