import type { ModuleDriver } from "./hybrid-composition";
import { PrismaPropertyRepository } from "../database/prisma-adapters/prisma-property-repository";
import { PrismaTerritoryReader } from "../database/prisma-adapters/prisma-territory-reader";
import { GetPropertyUseCase } from "../modules/territorios/application/get-property";
import { ListPropertiesUseCase } from "../modules/territorios/application/list-properties";
import type { PropertyRepository } from "../modules/territorios/application/property-repository";
import type { TerritoryReader } from "../modules/territorios/application/territory-reader";

/** Fornece imóveis e territórios persistidos no PostgreSQL no modo real. */
export function createTerritoriosModuleDriver(
  properties: PropertyRepository = new PrismaPropertyRepository(),
  territoryReader: TerritoryReader = new PrismaTerritoryReader(),
): ModuleDriver {
  return {
    module: "TERRITORIOS",
    createDependencies: () => ({
      properties: {
        get: new GetPropertyUseCase(properties),
        list: new ListPropertiesUseCase(properties),
      },
      territoryReader,
    }),
  };
}
