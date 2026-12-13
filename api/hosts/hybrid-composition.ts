import type { ApiUseCases } from "../modules/gestao/application/api-use-cases";
import type { PlatformModuleCode } from "../core/domain/module-entitlement";
import type { ModuleDriverModes } from "../core/domain/module-driver-mode";
import { readModuleDriverModes } from "../server/module-driver-config";

/** Um driver fornece somente as portas que substitui para um módulo. */
export interface ModuleDriver {
  readonly module: PlatformModuleCode;
  createDependencies(): Partial<ApiUseCases>;
}

export class ModuleDriverConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModuleDriverConfigurationError";
  }
}

const modulePorts: Record<PlatformModuleCode, readonly (keyof ApiUseCases)[]> =
  {
    TERRITORIOS: ["properties"],
    CAMPO: ["aceOperations"],
    ESTOQUE: ["inventoryOperations"],
    LABORATORIO: ["laboratoryOperations"],
    GESTAO: [
      "planningOperations",
      "sanitationOperations",
      "operationalReports",
      "resolveReportPeriod",
    ],
  };

/**
 * A implementação mock é a base de todas as capacidades. Drivers reais
 * substituem portas por módulo, sem compartilhar repositórios ou fazer joins.
 * Se dois módulos tentarem substituir a mesma porta, a composição falha
 * explicitamente até que o contrato seja dividido por domínio.
 */
export function composeHybridDependencies(
  mockDependencies: ApiUseCases,
  drivers: readonly ModuleDriver[],
  modes: ModuleDriverModes = readModuleDriverModes(),
): ApiUseCases {
  const driverByModule = new Map(
    drivers.map((driver) => [driver.module, driver]),
  );
  if (driverByModule.size !== drivers.length) {
    throw new ModuleDriverConfigurationError(
      "Há mais de um driver registrado para o mesmo módulo.",
    );
  }
  const composed: Partial<ApiUseCases> = { ...mockDependencies };
  const ownership = new Map<keyof ApiUseCases, PlatformModuleCode>();

  for (const [module, mode] of Object.entries(modes) as Array<
    [Lowercase<PlatformModuleCode>, "mock" | "real"]
  >) {
    if (mode === "mock") continue;
    const moduleCode = module.toLocaleUpperCase("pt-BR") as PlatformModuleCode;
    const driver = driverByModule.get(moduleCode);
    if (!driver) {
      throw new ModuleDriverConfigurationError(
        `O módulo ${moduleCode} está em modo real, mas não possui driver registrado.`,
      );
    }
    const dependencies = driver.createDependencies();
    const entries = Object.entries(dependencies) as Array<
      [keyof ApiUseCases, ApiUseCases[keyof ApiUseCases]]
    >;
    if (entries.length === 0) {
      throw new ModuleDriverConfigurationError(
        `O driver real do módulo ${moduleCode} não substituiu nenhuma porta.`,
      );
    }
    if (!entries.some(([key]) => modulePorts[moduleCode].includes(key))) {
      throw new ModuleDriverConfigurationError(
        `O driver ${moduleCode} não implementou uma porta pertencente ao próprio módulo.`,
      );
    }
    for (const [key, value] of entries) {
      const currentOwner = ownership.get(key);
      if (currentOwner) {
        throw new ModuleDriverConfigurationError(
          `A porta ${String(key)} foi reivindicada por ${currentOwner} e ${moduleCode}. Divida o contrato antes de ativar os dois drivers.`,
        );
      }
      ownership.set(key, moduleCode);
      composed[key] = value as never;
    }
  }

  return composed as ApiUseCases;
}
