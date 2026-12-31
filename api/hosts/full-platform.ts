import type { ApiUseCases } from "./api-use-cases";
import type { ApiPlugin } from "./api-plugin";
import {
  composeHybridApiDependencies,
  createRuntimeApiPlugins,
  createRuntimeModuleDrivers,
  ModuleDriverConfigurationError,
} from "./hybrid-composition";
import { buildApp } from "../server/fastify-app";
import { platformModuleCodes } from "../core/domain/module-entitlement";
import type { ModuleDriver } from "./hybrid-composition";
import {
  hasRuntimeDatabaseConnection,
  readModuleDriverModes,
} from "../server/module-driver-config";

function compositionModuleModes() {
  try {
    return readModuleDriverModes();
  } catch (error) {
    if (
      hasRuntimeDatabaseConnection() &&
      process.env.API_DEMO_MODE !== "true"
    ) {
      throw new ModuleDriverConfigurationError(
        error instanceof Error
          ? error.message
          : "Não foi possível validar os modos dos módulos para o runtime PostgreSQL.",
      );
    }
    throw error;
  }
}

export function createFullPlatformDependencies(
  plugins?: readonly ApiPlugin[],
  overrides: Partial<ApiUseCases> = {},
) {
  return composeHybridApiDependencies(
    plugins ?? createRuntimeApiPlugins(),
    overrides,
    createRuntimeModuleDrivers(),
    compositionModuleModes(),
  );
}

export function buildFullPlatformHost(
  overrides: Partial<ApiUseCases> = {},
  moduleDrivers?: readonly ModuleDriver[],
) {
  const modes = compositionModuleModes();
  const drivers = moduleDrivers ?? createRuntimeModuleDrivers();
  const dependencies = composeHybridApiDependencies(
    createRuntimeApiPlugins(),
    overrides,
    drivers,
    modes,
  );
  return buildApp(dependencies, {
    enabledModules: platformModuleCodes,
    moduleModes: modes,
  });
}

/** Entry point preservado para compor adapters diferentes do mock. */
export function buildHostWithPlugins(
  plugins?: readonly ApiPlugin[],
  overrides: Partial<ApiUseCases> = {},
  moduleDrivers?: readonly ModuleDriver[],
) {
  const modes = compositionModuleModes();
  const drivers = moduleDrivers ?? createRuntimeModuleDrivers();
  const dependencies = composeHybridApiDependencies(
    plugins ?? createRuntimeApiPlugins(),
    overrides,
    drivers,
    modes,
  );
  return buildApp(dependencies, {
    enabledModules: platformModuleCodes,
    moduleModes: modes,
  });
}
