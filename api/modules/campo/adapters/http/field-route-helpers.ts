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
    | "planningCycleReader"
    | "propertyQueries"
    | "resourceInScope"
    | "defaultCycleId"
    | "cycleKeyForId"
    | "domainEventBus"
    | "normalizeCycleId"
    | "resolveCycleId"
    | "normalizePropertyReference"
  >,
) {
  const readModels = new FieldReadModels({
    aceOperations: services.aceOperations,
    propertyQueries: services.propertyQueries,
    cycles: (municipalityId) =>
      services.planningCycleReader!.listCycles(municipalityId),
    defaultCycleId: async (municipalityId) =>
      (await services.planningCycleReader!.listCycles(municipalityId)).find(
        (cycle) => cycle.status === "ATIVO",
      )?.id ?? "",
    cycleKeyForId: async (cycleId, municipalityId) => {
      const cycle = (
        await services.planningCycleReader!.listCycles(municipalityId)
      ).find((item) => item.id === cycleId);
      if (!cycle) return undefined;
      const start = new Date(`${cycle.inicio}T12:00:00`);
      return `${start.getFullYear()}-${Math.floor(start.getMonth() / 2) + 1}`;
    },
  });
  for (const eventName of ["VisitRecorded", "SyncBatchCompleted"])
    services.domainEventBus?.subscribe(eventName, (event) => {
      readModels.invalidateVisitIndexes(event.prefeituraId);
    });
  return {
    normalizeCycleId: services.normalizeCycleId,
    resolveCycleId: services.resolveCycleId,
    normalizePropertyReference: services.normalizePropertyReference,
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
    visitsInCycle: readModels.visitsInCycle.bind(readModels),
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
