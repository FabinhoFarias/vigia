import type { ApiUseCases } from "../modules/gestao/application/api-use-cases";
import type { ApiPlugin } from "./api-plugin";
import { composeHybridApiDependencies } from "./hybrid-composition";
import { mockApiPlugin } from "./api-dependencies";
import { buildApp } from "../server/fastify-app";
import { platformModuleCodes } from "../core/domain/module-entitlement";
import type { ModuleDriver } from "./hybrid-composition";
import { readModuleDriverModes } from "../server/module-driver-config";

export function createFullPlatformDependencies(
  plugins: readonly ApiPlugin[] = [mockApiPlugin],
  overrides: Partial<ApiUseCases> = {},
) {
  return composeHybridApiDependencies(plugins, overrides);
}

export function buildFullPlatformHost(
  overrides: Partial<ApiUseCases> = {},
  moduleDrivers: readonly ModuleDriver[] = [],
) {
  const modes = readModuleDriverModes();
  const dependencies = composeHybridApiDependencies(
    [mockApiPlugin],
    overrides,
    moduleDrivers,
    modes,
  );
  return buildApp(dependencies, {
    enabledModules: platformModuleCodes,
    moduleModes: modes,
  });
}

/** Entry point preservado para compor adapters diferentes do mock. */
export function buildHostWithPlugins(
  plugins: readonly ApiPlugin[],
  overrides: Partial<ApiUseCases> = {},
  moduleDrivers: readonly ModuleDriver[] = [],
) {
  const modes = readModuleDriverModes();
  const dependencies = composeHybridApiDependencies(
    plugins,
    overrides,
    moduleDrivers,
    modes,
  );
  return buildApp(dependencies, {
    enabledModules: platformModuleCodes,
    moduleModes: modes,
  });
}
