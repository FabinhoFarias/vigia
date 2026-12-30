import {
  platformModuleCodes,
  type PlatformModuleCode,
} from "../core/domain/module-entitlement";
import type { ModuleDriverModes } from "../core/domain/module-driver-mode";
import { allowsDemoFallbacks } from "../core/domain/runtime-mode";

const environmentKeys: Record<PlatformModuleCode, keyof NodeJS.ProcessEnv> = {
  TERRITORIOS: "MODULE_MODE_TERRITORIOS",
  CAMPO: "MODULE_MODE_CAMPO",
  ESTOQUE: "MODULE_MODE_ESTOQUE",
  LABORATORIO: "MODULE_MODE_LABORATORIO",
  GESTAO: "MODULE_MODE_GESTAO",
};

const runtimeDatabaseUrlKeys = [
  "POSTGRES_PRISMA_URL",
  "POSTGRES_URL",
  "DATABASE_URL",
  "POSTGRES_URL_NON_POOLING",
] as const;

export function hasRuntimeDatabaseConnection(
  environment: Partial<NodeJS.ProcessEnv> = process.env,
) {
  return runtimeDatabaseUrlKeys.some((key) =>
    Boolean(environment[key]?.trim()),
  );
}

export function shouldUsePrismaInstitutionalIdentityStore(
  environment: Partial<NodeJS.ProcessEnv> = process.env,
) {
  return (
    hasRuntimeDatabaseConnection(environment) &&
    environment.NODE_ENV !== "test" &&
    environment.E2E_LOCAL_TESTS !== "true"
  );
}

export function readModuleDriverModes(
  environment: Partial<NodeJS.ProcessEnv> = process.env,
): ModuleDriverModes {
  const databaseConfigured = hasRuntimeDatabaseConnection(environment);
  const demoOrTest = allowsDemoFallbacks(environment);
  const explicitProductionDemo =
    environment.NODE_ENV === "production" &&
    environment.API_DEMO_MODE === "true";
  const mockDefaultsAllowed =
    !databaseConfigured || demoOrTest || explicitProductionDemo;
  const modes = {} as ModuleDriverModes;
  for (const code of platformModuleCodes) {
    const key = code.toLocaleLowerCase(
      "pt-BR",
    ) as Lowercase<PlatformModuleCode>;
    const configured = environment[environmentKeys[code]]?.trim().toLowerCase();
    if (configured && configured !== "mock" && configured !== "real") {
      throw new Error(`${environmentKeys[code]} deve ser mock ou real.`);
    }
    if (!configured && !mockDefaultsAllowed)
      throw new Error(
        `${environmentKeys[code]} deve ser configurada, ou API_DEMO_MODE=true deve habilitar explicitamente o runtime mock.`,
      );
    if (
      configured === "mock" &&
      environment.NODE_ENV === "production" &&
      !explicitProductionDemo &&
      databaseConfigured
    )
      throw new Error(
        `${environmentKeys[code]}=mock exige API_DEMO_MODE=true em produção.`,
      );
    modes[key] = configured === "real" && databaseConfigured ? "real" : "mock";
  }
  return modes;
}
