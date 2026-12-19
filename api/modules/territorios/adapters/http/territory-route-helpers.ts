import type { Request } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";
import {
  TerritoryReadModels,
  type TerritoryActor,
} from "../../application/territory-read-models";
import { normalizePropertyReference } from "../../domain/property";

const actorFor = (request: Request): TerritoryActor => ({
  municipalityId: request.user!.municipalityId,
  role: request.user?.role,
  userId: request.user?.id,
});

/** Adaptador HTTP: traduz identidade e recurso da requisição para read models. */
export function createTerritoryRouteHelpers(
  services: Pick<
    ApiRouteServices,
    "territoryReader" | "propertyQueries" | "resourceInScope"
  >,
) {
  const readModels = new TerritoryReadModels({
    properties: services.propertyQueries,
    territories: (municipalityId) =>
      services.territoryReader!.listTerritories(municipalityId),
  });
  const inScope =
    (request: Request) =>
    (resource: Parameters<typeof services.resourceInScope>[1]) =>
      services.resourceInScope(request, resource);
  return {
    normalizePropertyReference,
    territoryInScope: (
      request: Request,
      territory: import("../../domain/operational-territory").TerritoryRecord,
    ) => services.resourceInScope(request, territory),
    scopedPropertyIds: (request: Request) =>
      readModels.scopedPropertyIds(actorFor(request), inScope(request)),
    getScopedProperties: (request: Request) =>
      readModels.scopedProperties(actorFor(request), inScope(request)),
    scopedTerritories: (request: Request) =>
      readModels.scopedTerritories(actorFor(request), inScope(request)),
    propertyBelongsToRequest: (propertyId: unknown, request: Request) =>
      readModels.propertyInScope(
        typeof propertyId === "string"
          ? normalizePropertyReference(propertyId)
          : propertyId,
        actorFor(request),
        inScope(request),
      ),
    territoryCoverage: readModels.coverage.bind(readModels),
    territoryPrioritization: readModels.prioritization.bind(readModels),
    territoryBlocks: (
      request: Request,
      input: Parameters<TerritoryReadModels["blocks"]>[0],
    ) =>
      readModels.blocks({
        ...input,
        municipalityId: actorFor(request).municipalityId,
      }),
    projectTerritoryProperty: readModels.projectProperty.bind(readModels),
  };
}
