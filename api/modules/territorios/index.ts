import type { ApiRouteServices } from "../../http-contracts";
import type { ModuleHttpRegistrationContext } from "../../core/adapters/http/module-http-context";
import { registerRoutes } from "./adapters/http/routes";

export const territoriosModule = {
  codigo: "TERRITORIOS",
  paths: ["/territorios", "/quarteiroes", "/imoveis", "/atribuicoes"],
} as const;

export interface TerritoriosOverrides {
  /** Portas e projeções substituíveis deste módulo. */
  services: ApiRouteServices;
}

export function registerTerritoriosModule(
  context: ModuleHttpRegistrationContext,
  overrides: TerritoriosOverrides,
) {
  registerRoutes(context.app, overrides.services);
}

export type { Territory, TerritoryKind } from "./domain/territory";
export type { TerritoryReader } from "./application/territory-reader";
export { RelationalMockTerritoryReader } from "./adapters/mock/relational-territory-reader";
export * from "./domain/map-bounds";
export * from "./domain/operational-territory";
export * from "./domain/location-event";
export * from "./application/property-queries";
export * from "./domain/property";
export * from "./application/property-repository";
export { createTerritoryRouteHelpers } from "./adapters/http/territory-route-helpers";
