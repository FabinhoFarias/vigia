import type { Request } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";
import {
  FieldReadModels,
  type FieldActor,
} from "../../application/field-read-models";

const actorFor = (request: Request): FieldActor => ({
  municipalityId: request.user!.municipalityId,
  role: request.user?.role,
  userId: request.user?.id,
});

/** Adaptador HTTP: converte Request para o contrato dos read models de campo. */
export function createFieldRouteHelpers(
  services: Pick<
    ApiRouteServices,
    | "aceOperations"
    | "catalogData"
    | "propertyQueries"
    | "resourceInScope"
    | "defaultCycleId"
    | "cycleKeyForId"
  >,
) {
  const readModels = new FieldReadModels({
    aceOperations: services.aceOperations,
    propertyQueries: services.propertyQueries,
    cycles: services.catalogData.ciclos,
    defaultCycleId: services.defaultCycleId,
    cycleKeyForId: services.cycleKeyForId,
  });
  return {
    operationalSnapshot: (
      municipalityId: string,
      cycleId?: string,
      request?: Request,
    ) =>
      readModels.operationalSnapshot(
        municipalityId,
        cycleId,
        request ? actorFor(request) : undefined,
        request
          ? (property) => services.resourceInScope(request, property)
          : undefined,
      ),
    normalizeVisit: readModels.normalizeVisit.bind(readModels),
    latestVisitIndexByProperty:
      readModels.latestVisitIndexByProperty.bind(readModels),
    visitIndexByPropertyAndCycle:
      readModels.visitIndexByPropertyAndCycle.bind(readModels),
    visitBelongsToRequest: (visitId: string, request: Request) =>
      readModels.visitBelongsToActor(visitId, actorFor(request), (property) =>
        services.resourceInScope(request, property),
      ),
  };
}
