import type { ApiRouteServices } from "../../http-contracts";
import type { ModuleHttpRegistrationContext } from "../../core/adapters/http/module-http-context";
import { registerRoutes } from "./adapters/http/routes";

export const laboratorioModule = {
  codigo: "LABORATORIO",
  paths: ["/amostras", "/laboratorio/amostras"],
} as const;

export interface LaboratorioOverrides {
  services: ApiRouteServices;
}

export function registerLaboratorioModule(
  context: ModuleHttpRegistrationContext,
  overrides: LaboratorioOverrides,
) {
  registerRoutes(context.app, overrides.services);
}

export type { LaboratorySample, SampleState } from "./domain/sample";
export type { LaboratorySampleRepository } from "./application/sample-repository";
export { LaboratoryOperationsUseCases } from "./application/laboratory-operations";
export { RelationalMockLaboratorySampleRepository } from "./adapters/mock/relational-laboratory-sample-repository";
export type {
  CompleteSampleAnalysisInput,
  CreateExternalSampleInput,
  LaboratoryOperations,
  LaboratorySampleRecord,
  ReceiveSampleInput,
} from "./application/laboratory-contracts";
export * from "./domain/sample-record";
