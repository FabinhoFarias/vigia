import type { ApiRouteServices } from "../../http-contracts";
import type { ModuleHttpRegistrationContext } from "../../core/adapters/http/module-http-context";
import { registerRoutes as registerPlanningRoutes } from "./adapters/http/planning.routes";
import { registerRoutes as registerOccurrenceRoutes } from "./adapters/http/occurrences.routes";
import { registerRoutes as registerReportRoutes } from "./adapters/http/reports.routes";
import { registerTaskRoutes } from "./adapters/http/tasks.routes";

export const gestaoModule = {
  codigo: "GESTAO",
  paths: [
    "/planejamento",
    "/ocorrencias",
    "/relatorios",
    "/priorizacao",
    "/diagnostico",
    "/tarefas",
  ],
} as const;

export interface GestaoOverrides {
  services: ApiRouteServices;
  enabled: boolean;
  occurrencesEnabled: boolean;
}

export function registerGestaoModule(
  context: ModuleHttpRegistrationContext,
  overrides: GestaoOverrides,
) {
  const { services, enabled, occurrencesEnabled } = overrides;
  if (enabled) {
    registerPlanningRoutes(context.app, services);
    registerReportRoutes(context.app, services);
    registerTaskRoutes(context.app, services);
  }
  if (occurrencesEnabled) registerOccurrenceRoutes(context.app, services);
}

export { coveragePercentage } from "./domain/territorial-coverage";
export type { PlanningCycleRepository } from "./application/planning-cycle-repository";
export type { SanitationRepository } from "./application/sanitation-repository";
export { PlanningCycleUseCases } from "./application/planning-cycle-use-cases";
export { SanitationOperationsUseCases } from "./application/sanitation-operations";
export { TaskOperations } from "./application/task-operations";
export type { TaskRepository } from "./application/task-repository";
export type {
  CreateTaskInput,
  TaskOriginType,
  TaskPriority,
  TaskRecord,
  TaskStatus,
} from "./domain/task";
export { RelationalMockPlanningCycleRepository } from "./adapters/mock/relational-mock-planning-cycle-repository";
export { RelationalMockPlanningCycleWrites } from "./adapters/mock/relational-mock-planning-cycle-writes";
export { RelationalMockSanitationRepository } from "./adapters/mock/relational-mock-sanitation-repository";
export type { OperationalReadModelReader } from "./application/operational-read-model";
export { CallbackOperationalReadModel } from "./adapters/mock/callback-operational-read-model";
export type {
  GetManagementPropertyPort,
  ListManagementPropertiesPort,
  ManagementPropertyReader,
  ManagementTerritoryRecord,
} from "./application/management-read-ports";
export type {
  CreateCycleActionInput,
  CreateCycleInput,
  CycleActionRecord,
  UpdateCycleInput,
} from "./application/planning-contracts";
export type {
  CreateSanitationOccurrenceInput,
  SanitationOccurrenceRecord,
  SanitationStatus,
  SanitationTerritoryRef,
} from "./application/sanitation-contracts";
export * from "./domain/cycle";
export { createReportRouteHelpers } from "./adapters/http/report-route-helpers";
