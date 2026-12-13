export const territoriosModule = {
  codigo: "TERRITORIOS",
  paths: ["/territorios", "/quarteiroes", "/imoveis", "/atribuicoes"],
} as const;

export { registerRoutes as registerHttpRoutes } from "./adapters/http/routes";

export type { Territory, TerritoryKind } from "./domain/territory";
export type { TerritoryReader } from "./application/territory-reader";
export { RelationalMockTerritoryReader } from "./adapters/mock/relational-territory-reader";
