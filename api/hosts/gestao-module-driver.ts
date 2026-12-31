import type { ModuleDriver } from "./hybrid-composition";
import { PrismaOperationalReportRepository } from "../database/prisma-adapters/prisma-operational-report-repository";
import { PrismaPlanningCycleRepository } from "../database/prisma-adapters/prisma-planning-cycle-repository";
import { PrismaPropertyRepository } from "../database/prisma-adapters/prisma-property-repository";
import { PrismaSanitationRepository } from "../database/prisma-adapters/prisma-sanitation-repository";
import { PrismaTaskRepository } from "../database/prisma-adapters/prisma-task-repository";
import { GetOperationalReportSnapshotUseCase } from "../modules/gestao/application/get-operational-report-snapshot";
import { PlanningCycleUseCases } from "../modules/gestao/application/planning-cycle-use-cases";
import { ResolveReportPeriodUseCase } from "../modules/gestao/application/resolve-report-period";
import { SanitationOperationsUseCases } from "../modules/gestao/application/sanitation-operations";
import { TaskOperations } from "../modules/gestao/application/task-operations";
import type { OperationalReportRepository } from "../modules/gestao/application/operational-report-repository";
import type { PlanningCycleRepository } from "../modules/gestao/application/planning-cycle-repository";
import type { SanitationRepository } from "../modules/gestao/application/sanitation-repository";
import type { TaskRepository } from "../modules/gestao/application/task-repository";
import type { PropertyRepository } from "../modules/territorios/application/property-repository";

export interface GestaoModuleDriverDependencies {
  planningCycleReader?: PlanningCycleRepository;
  sanitationRepository?: SanitationRepository;
  taskRepository?: TaskRepository;
  operationalReportRepository?: OperationalReportRepository;
  properties?: PropertyRepository;
}

/** Fornece os casos de uso de Gestão por adapters PostgreSQL tenant-scoped. */
export function createGestaoModuleDriver(
  dependencies: GestaoModuleDriverDependencies = {},
): ModuleDriver {
  const planningCycleReader =
    dependencies.planningCycleReader ?? new PrismaPlanningCycleRepository();
  const sanitationRepository =
    dependencies.sanitationRepository ?? new PrismaSanitationRepository();
  const taskRepository =
    dependencies.taskRepository ?? new PrismaTaskRepository();
  const properties = dependencies.properties ?? new PrismaPropertyRepository();
  const reportRepository =
    dependencies.operationalReportRepository ??
    new PrismaOperationalReportRepository(properties);

  return {
    module: "GESTAO",
    createDependencies: () => ({
      planningOperations: new PlanningCycleUseCases(planningCycleReader),
      sanitationOperations: new SanitationOperationsUseCases(
        sanitationRepository,
      ),
      operationalReports: new GetOperationalReportSnapshotUseCase(
        reportRepository,
      ),
      resolveReportPeriod: new ResolveReportPeriodUseCase(),
      planningCycleReader,
      taskOperations: new TaskOperations(taskRepository),
    }),
  };
}
