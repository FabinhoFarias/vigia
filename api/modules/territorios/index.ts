import type { ApiRouteServices } from "../../http-contracts";
import type { ModuleHttpRegistrationContext } from "../../core/adapters/http/module-http-context";
import { registerTerritoriesRoutes } from "./adapters/http/territories.routes";
import { registerPropertiesRoutes } from "./adapters/http/properties.routes";
import { registerLocationEventsRoutes } from "./adapters/http/location-events.routes";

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
  registerTerritoriesRoutes(context.app, overrides.services);
  registerPropertiesRoutes(context.app, overrides.services);
  registerLocationEventsRoutes(context.app, overrides.services);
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
