import { buildHostWithPlugins } from "./hosts/full-platform";
import { createHybridApiRuntime } from "./hosts/hybrid-composition";
import type { ApiPlugin } from "./hosts/api-plugin";
import type { ApiUseCases } from "./modules/gestao/application/api-use-cases";

/** Raiz de composição: monta o adapter HTTP com os plugins escolhidos. */
export function createApiWithPlugins(
  plugins: readonly ApiPlugin[],
  overrides: Partial<ApiUseCases> = {},
) {
  if (
    plugins.length === 1 &&
    plugins[0]?.name === "mock-in-memory" &&
    Object.keys(overrides).length === 0
  )
    return createHybridApiRuntime(() => buildHostWithPlugins(plugins));
  return buildHostWithPlugins(plugins, overrides);
}
