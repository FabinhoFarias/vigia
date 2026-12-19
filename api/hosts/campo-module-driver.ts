import type { ApiUseCases } from "./api-use-cases";
import type { CampoModuleOverrides } from "../modules/campo";
import type { ModuleDriver } from "./hybrid-composition";

/** Adapta as portas reais de Campo para o contrato consumido pela API. */
export function createCampoModuleDriver(
  overrides: CampoModuleOverrides,
  createAceOperations: (
    overrides: CampoModuleOverrides,
  ) => ApiUseCases["aceOperations"],
): ModuleDriver {
  return {
    module: "CAMPO",
    createDependencies: () => ({
      aceOperations: createAceOperations(overrides),
      syncOperations: overrides.syncOperationRepository,
      ...(overrides.attachmentStoragePort
        ? { attachmentStorage: overrides.attachmentStoragePort }
        : {}),
    }),
  };
}
