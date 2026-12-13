import type { Express } from "express";
import type { ApiUseCases } from "../../backend/application/ports/inbound/api-use-cases";
import type { RouteUtilities } from "../../http-contracts";
import { createApiRouteServices } from "../gestao";
import { registerRoutes } from "./adapters/http/routes";

export const territoriosModule = {
  codigo: "TERRITORIOS",
  paths: ["/territorios", "/quarteiroes", "/imoveis", "/atribuicoes"],
} as const;

export function registerTerritoriosModule(
  app: Express,
  dependencies: ApiUseCases,
  utilities: RouteUtilities,
) {
  registerRoutes(app, createApiRouteServices(dependencies, utilities));
}

export type { Territory, TerritoryKind } from "./domain/territory";
export type { TerritoryReader } from "./application/territory-reader";
export { RelationalMockTerritoryReader } from "./adapters/mock/relational-territory-reader";
