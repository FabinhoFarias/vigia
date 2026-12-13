import type { Request } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";

export function createTerritoryRouteHelpers({
  municipalCatalog,
  catalogData,
  propertyQueries,
  resourceInScope,
}: Pick<
  ApiRouteServices,
  "municipalCatalog" | "catalogData" | "propertyQueries" | "resourceInScope"
>) {
  function territoryInScope(
    request: Request,
    territory: ReturnType<typeof municipalCatalog.territories>[number],
  ) {
    return resourceInScope(request, territory);
  }

  async function scopedPropertyIds(request: Request) {
    const properties = await getScopedProperties(request);
    return new Set(
      properties
        .filter((property) => resourceInScope(request, property))
        .map((property) => property.id),
    );
  }

  async function getScopedProperties(request: Request) {
    const properties = await propertyQueries.list.execute({
      municipalityId: request.user!.municipalityId,
      ...(request.user?.role === "AGENTE_CAMPO"
        ? { assignedAceId: request.user.id }
        : {}),
    });
    return properties.filter(
      (property) =>
        property.municipalityId === request.user!.municipalityId &&
        resourceInScope(request, property),
    );
  }

  async function scopedTerritories(request: Request) {
    const territories = catalogData.territorios.filter(
      (territory) =>
        territory.municipalityId === request.user!.municipalityId &&
        territoryInScope(request, territory),
    );
    if (request.user?.role !== "AGENTE_CAMPO") return territories;
    const ownedNeighborhoods = new Set(
      (await getScopedProperties(request)).map(
        (property) => property.neighborhood,
      ),
    );
    return territories.filter((territory) =>
      ownedNeighborhoods.has(territory.nome),
    );
  }

  async function propertyBelongsToRequest(
    propertyId: unknown,
    request: Request,
  ) {
    if (typeof propertyId !== "string" || !propertyId) return null;
    const property = await propertyQueries.get.execute(
      propertyId,
      request.user!.municipalityId,
    );
    if (!property || property.municipalityId !== request.user!.municipalityId)
      return null;
    if (!resourceInScope(request, property)) return null;
    if (
      request.user?.role === "AGENTE_CAMPO" &&
      property.assignedAceId !== request.user.id
    )
      return null;
    return property;
  }

  return {
    territoryInScope,
    scopedPropertyIds,
    getScopedProperties,
    scopedTerritories,
    propertyBelongsToRequest,
  };
}
