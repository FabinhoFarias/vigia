import type { OperationalRecord } from "../../../core/domain/operational-record";
import type { AceOperationsRepository } from "./ace-operations-repository";
import type { PropertyProjection } from "../../../core/domain/property-projection";

export interface FieldActor {
  municipalityId: string;
  role?: string;
  userId?: string;
}

export type FieldProperty = PropertyProjection;

export interface FieldReadModelPorts {
  aceOperations: Pick<AceOperationsRepository, "visits" | "visit">;
  propertyQueries: {
    list: {
      execute(query: {
        municipalityId: string;
        assignedAceId?: string;
      }): Promise<FieldProperty[]>;
    };
    get: {
      execute(
        id: string,
        municipalityId: string,
      ): Promise<FieldProperty | null>;
    };
  };
  cycles: readonly { id: string; municipalityId: string }[];
  defaultCycleId(municipalityId: string): string;
  cycleKeyForId(cycleId: string): string | undefined;
}

/** Read models de campo: filtragem e normalização fora do adapter HTTP. */
export class FieldReadModels {
  constructor(private readonly ports: FieldReadModelPorts) {}

  async operationalSnapshot(
    municipalityId: string,
    cycleId?: string,
    actor?: FieldActor,
    isInScope?: (property: FieldProperty) => boolean,
  ) {
    const activeCycleId = cycleId ?? this.ports.defaultCycleId(municipalityId);
    const municipalityProperties =
      await this.ports.propertyQueries.list.execute({
        municipalityId,
        ...(actor?.role === "AGENTE_CAMPO" && actor.userId
          ? { assignedAceId: actor.userId }
          : {}),
      });
    const properties = municipalityProperties.filter(
      (property) =>
        property.municipalityId === municipalityId &&
        (!isInScope || isInScope(property)),
    );
    const assignedProperties = properties.filter(
      (property) => property.assignedAceId,
    );
    const propertyIds = new Set(properties.map((property) => property.id));
    const visits = this.ports.aceOperations
      .visits({ municipalityId })
      .filter(
        (visit) =>
          propertyIds.has(String(visit.imovelId ?? "")) &&
          (actor?.role !== "AGENTE_CAMPO" || visit.aceId === actor.userId) &&
          String(visit.cicloId ?? this.ports.defaultCycleId(municipalityId)) ===
            activeCycleId,
      );
    return {
      properties,
      assignedProperties,
      visits,
      visitedPropertyIds: new Set(
        visits.map((visit) => String(visit.imovelId ?? "")),
      ),
      cicloId: activeCycleId,
    };
  }

  normalizeVisit(visit: Record<string, unknown> | null) {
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

  latestVisitIndexByProperty(municipalityId: string) {
    const latestVisits = new Map<string, OperationalRecord>();
    for (const visit of this.ports.aceOperations.visits({ municipalityId })) {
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

  visitIndexByPropertyAndCycle(municipalityId: string) {
    const availableCycles = this.ports.cycles.filter(
      (cycle) => cycle.municipalityId === municipalityId,
    );
    type CycleVisitSummary = {
      id: string;
      acesso: "REALIZADO" | "FECHADO" | "RECUSA";
      dataAtividade: string;
      formulario: { depositos: Record<string, number> };
    };
    const index = new Map<string, Record<string, CycleVisitSummary | null>>();
    for (const visit of this.ports.aceOperations.visits({ municipalityId })) {
      const propertyId = String(visit.imovelId ?? "");
      const cycleKey = this.ports.cycleKeyForId(String(visit.cicloId ?? ""));
      if (!propertyId || !cycleKey) continue;
      const visitsForProperty = index.get(propertyId) ?? {};
      const previous = visitsForProperty[cycleKey];
      const currentDate = String(visit.dataAtividade ?? visit.createdAt ?? "");
      if (!previous || currentDate >= previous.dataAtividade) {
        const form = (visit.formulario ?? {}) as Record<string, unknown>;
        visitsForProperty[cycleKey] = {
          id: String(visit.id),
          acesso: visit.acesso as CycleVisitSummary["acesso"],
          dataAtividade: currentDate,
          formulario: {
            depositos: (form.depositos ?? {}) as Record<string, number>,
          },
        };
        index.set(propertyId, visitsForProperty);
      }
    }
    for (const [propertyId, visitsForProperty] of index) {
      for (const cycle of availableCycles) {
        const key = this.ports.cycleKeyForId(cycle.id);
        if (key && !(key in visitsForProperty)) visitsForProperty[key] = null;
      }
      index.set(propertyId, visitsForProperty);
    }
    return index;
  }

  async visitBelongsToActor(
    visitId: string,
    actor: FieldActor,
    isInScope: (property: FieldProperty) => boolean,
  ) {
    const visit = this.ports.aceOperations.visit(visitId, actor.municipalityId);
    if (
      !visit ||
      (actor.role === "AGENTE_CAMPO" && visit.aceId !== actor.userId)
    )
      return null;
    const property = await this.ports.propertyQueries.get.execute(
      String(visit.imovelId ?? ""),
      actor.municipalityId,
    );
    if (!property || !isInScope(property)) return null;
    return visit;
  }
}
