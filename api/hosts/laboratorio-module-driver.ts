import type { ModuleDriver } from "./hybrid-composition";
import { PrismaLaboratorySampleRepository } from "../database/prisma-adapters/prisma-laboratory-sample-repository";
import { LaboratoryOperationsUseCases } from "../modules/laboratorio/application/laboratory-operations";
import type { LaboratorySampleRepository } from "../modules/laboratorio/application/sample-repository";

/** Fornece operações e leitura de amostras atendidas pelo PostgreSQL. */
export function createLaboratorioModuleDriver(
  repository: LaboratorySampleRepository = new PrismaLaboratorySampleRepository(),
): ModuleDriver {
  return {
    module: "LABORATORIO",
    createDependencies: () => ({
      laboratoryOperations: new LaboratoryOperationsUseCases(repository),
      sampleReader: repository,
    }),
  };
}
