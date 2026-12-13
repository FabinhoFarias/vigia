import type { ApiUseCases } from "../modules/gestao/application/api-use-cases";
import {
  composeHybridApiDependencies,
  type ApiDependencyPlugin,
  type ModuleDriver,
} from "./hybrid-composition";
import type { ModuleDriverModes } from "../core/domain/module-driver-mode";

/** Fachada compatível para registro de plugins da API. */
export type ApiPlugin = ApiDependencyPlugin;

/** Fachada legada; a composição é centralizada no composition root híbrido. */
export function composeApiDependencies(
  plugins: readonly ApiPlugin[],
  overrides: Partial<ApiUseCases> = {},
  moduleDrivers: readonly ModuleDriver[] = [],
  moduleModes?: ModuleDriverModes,
): ApiUseCases {
  return composeHybridApiDependencies(
    plugins,
    overrides,
    moduleDrivers,
    moduleModes,
  );
}
