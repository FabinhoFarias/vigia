import type { ApiUseCases } from "../backend/application/ports/inbound/api-use-cases";
import {
  composeApiDependencies,
  type ApiPlugin,
} from "../backend/composition/api-plugin";
import { mockApiPlugin } from "../backend/composition/api-dependencies";
import { buildApp } from "../server/fastify-app";
import { platformModuleCodes } from "../core/domain/module-entitlement";
import {
  composeHybridDependencies,
  type ModuleDriver,
} from "./hybrid-composition";
import { readModuleDriverModes } from "../server/module-driver-config";

export function createFullPlatformDependencies(
  plugins: readonly ApiPlugin[] = [mockApiPlugin],
  overrides: Partial<ApiUseCases> = {},
) {
  return composeApiDependencies(plugins, overrides);
}

export function buildFullPlatformHost(
  overrides: Partial<ApiUseCases> = {},
  moduleDrivers: readonly ModuleDriver[] = [],
) {
  const modes = readModuleDriverModes();
  const mockDependencies = createFullPlatformDependencies(
    [mockApiPlugin],
    overrides,
  );
  const dependencies = composeHybridDependencies(
    mockDependencies,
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
  const dependencies = createFullPlatformDependencies(plugins, overrides);
  return buildApp(
    composeHybridDependencies(dependencies, moduleDrivers, modes),
    { enabledModules: platformModuleCodes, moduleModes: modes },
  );
}
