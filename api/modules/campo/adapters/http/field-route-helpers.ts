import type { Request } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";

export function createFieldRouteHelpers({
  aceOperations,
  catalogData,
  propertyQueries,
  resourceInScope,
  defaultCycleId,
  cycleKeyForId,
}: Pick<
  ApiRouteServices,
  | "aceOperations"
  | "catalogData"
  | "propertyQueries"
  | "resourceInScope"
  | "defaultCycleId"
  | "cycleKeyForId"
>) {
  async function operationalSnapshot(
    municipalityId: string,
    cicloId?: string,
    request?: Request,
  ) {
    const cicloAtivo = cicloId ?? defaultCycleId(municipalityId);
    const municipalityProperties = await propertyQueries.list.execute({
      municipalityId,
      ...(request?.user?.role === "AGENTE_CAMPO"
        ? { assignedAceId: request.user.id }
        : {}),
    });
    const properties = municipalityProperties.filter(
      (property) =>
        property.municipalityId === municipalityId &&
        (!request || resourceInScope(request, property)),
    );
    const assignedProperties = properties.filter(
      (property) => property.assignedAceId,
    );
    const propertyIds = new Set(properties.map((property) => property.id));
    const visits = aceOperations
      .visits({ municipalityId })
      .filter(
        (visit) =>
          propertyIds.has(String(visit.imovelId ?? "")) &&
          (request?.user?.role !== "AGENTE_CAMPO" ||
            visit.aceId === request.user.id) &&
          String(visit.cicloId ?? defaultCycleId(municipalityId)) ===
            cicloAtivo,
      );
    const visitedPropertyIds = new Set(
      visits.map((visit) => String(visit.imovelId ?? "")),
    );
    return {
      properties,
      assignedProperties,
      visits,
      visitedPropertyIds,
      cicloId: cicloAtivo,
    };
  }

  function normalizeVisit(visit: Record<string, unknown> | null) {
    if (!visit) return null;
    const createdAt = String(visit.createdAt ?? new Date().toISOString());
    return {
      ...visit,
      dataAtividade: String(visit.dataAtividade ?? createdAt.slice(0, 10)),
      formulario: (visit.formulario ?? {}) as Record<string, unknown>,
      operacaoSync: visit.operacaoSync ?? {
        operationUuid: String(visit.id),
        status: visit.status === "SINCRONIZADO" ? "RECEBIDA" : "PENDENTE",
        recebidaEm: visit.status === "SINCRONIZADO" ? createdAt : null,
      },
    };
  }

  function latestVisitIndexByProperty(municipalityId: string) {
    const latestVisits = new Map<string, Record<string, unknown>>();
    for (const visit of aceOperations.visits({ municipalityId })) {
      const propertyId = String(visit.imovelId ?? "");
      if (!propertyId) continue;
      const current = latestVisits.get(propertyId);
      const currentDate = String(visit.dataAtividade ?? visit.createdAt ?? "");
      const previousDate = String(
        current?.dataAtividade ?? current?.createdAt ?? "",
      );
      if (!current || currentDate >= previousDate)
        latestVisits.set(propertyId, visit);
    }
    return latestVisits;
  }

  function visitIndexByPropertyAndCycle(municipalityId: string) {
    const availableCycles = catalogData.ciclos.filter(
      (cycle) => cycle.municipalityId === municipalityId,
    );
    type CycleVisitSummary = {
      id: string;
      acesso: "REALIZADO" | "FECHADO" | "RECUSA";
      dataAtividade: string;
      formulario: { depositos: Record<string, number> };
    };
    const index = new Map<string, Record<string, CycleVisitSummary | null>>();
    for (const visit of aceOperations.visits({ municipalityId })) {
      const propertyId = String(visit.imovelId ?? "");
      const cycleKey = cycleKeyForId(String(visit.cicloId ?? ""));
      if (!propertyId || !cycleKey) continue;

      const visitsForProperty = index.get(propertyId) ?? {};
      const previous = visitsForProperty[cycleKey];
      const currentDate = String(visit.dataAtividade ?? visit.createdAt ?? "");
      const previousDate = String(previous?.dataAtividade ?? "");
      if (!previous || currentDate >= previousDate) {
        const form = (visit.formulario ?? {}) as Record<string, unknown>;
        const deposits = (form.depositos ?? {}) as Record<string, number>;
        visitsForProperty[cycleKey] = {
          id: String(visit.id),
          acesso: visit.acesso as CycleVisitSummary["acesso"],
          dataAtividade: String(visit.dataAtividade ?? visit.createdAt ?? ""),
          formulario: { depositos: deposits },
        };
        index.set(propertyId, visitsForProperty);
      }
    }

    // A presença explícita de null diferencia "sem visita neste ciclo" de
    // "histórico não carregado" no contrato consumido pela tela.
    for (const [propertyId, visitsForProperty] of index) {
      for (const cycle of availableCycles) {
        const key = cycleKeyForId(cycle.id);
        if (key && !(key in visitsForProperty)) visitsForProperty[key] = null;
      }
      index.set(propertyId, visitsForProperty);
    }
    return index;
  }

  async function visitBelongsToRequest(visitId: string, request: Request) {
    const visit = aceOperations.visit(visitId, request.user!.municipalityId);
    if (
      !visit ||
      (request.user?.role === "AGENTE_CAMPO" && visit.aceId !== request.user.id)
    )
      return null;
    const property = await propertyQueries.get.execute(
      String(visit.imovelId ?? ""),
      request.user!.municipalityId,
    );
    if (!property || !resourceInScope(request, property)) return null;
    return visit;
  }
  return {
    operationalSnapshot,
    normalizeVisit,
    latestVisitIndexByProperty,
    visitIndexByPropertyAndCycle,
    visitBelongsToRequest,
  };
}
