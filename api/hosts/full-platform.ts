import type { ApiUseCases } from "../backend/application/ports/inbound/api-use-cases";
import {
  composeApiDependencies,
  type ApiPlugin,
} from "../backend/composition/api-plugin";
import { mockApiPlugin } from "../backend/composition/api-dependencies";
import { buildApp } from "../server/fastify-app";
import { platformModuleCodes } from "../core/domain/module-entitlement";

export function createFullPlatformDependencies(
  plugins: readonly ApiPlugin[] = [mockApiPlugin],
  overrides: Partial<ApiUseCases> = {},
) {
  return composeApiDependencies(plugins, overrides);
}

export function buildFullPlatformHost(overrides: Partial<ApiUseCases> = {}) {
  return buildApp(createFullPlatformDependencies([mockApiPlugin], overrides), {
    enabledModules: platformModuleCodes,
  });
}

/** Entry point preservado para compor adapters diferentes do mock. */
export function buildHostWithPlugins(
  plugins: readonly ApiPlugin[],
  overrides: Partial<ApiUseCases> = {},
) {
  return buildApp(createFullPlatformDependencies(plugins, overrides), {
    enabledModules: platformModuleCodes,
  });
}
