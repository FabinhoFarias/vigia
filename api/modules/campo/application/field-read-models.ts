import type { OperationalRecord } from "../../../core/domain/operational-record";
import type { AceOperationsRepository } from "./ace-operations-repository";
import type { PropertyProjection } from "../../../core/domain/property-projection";

export interface FieldActor {
  municipalityId: string;
  role?: string;
  userId?: string;
}

export type FieldProperty = PropertyProjection;

type CycleVisitSummary = {
  id: string;
  acesso: "REALIZADO" | "FECHADO" | "RECUSA";
  situacao?: "TRABALHADO" | "FECHADA" | "RECUSADA" | "DESOCUPADO";
  dataAtividade: string;
  visitadoEm?: string;
  formulario: { depositos: Record<string, number> };
};

type VisitIndexes = {
  latestByProperty: Map<string, OperationalRecord>;
  byPropertyAndCycle: Map<string, Record<string, CycleVisitSummary | null>>;
};

export interface FieldCycleWindow {
  id: string;
  municipalityId: string;
  inicio?: string;
  fim?: string;
  status?: string;
}

const recifeDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Recife",
});

export function localReferenceDate(now = new Date()) {
  return recifeDateFormatter.format(now);
}

export function isVisitWithinCycleWindow(
  visit: OperationalRecord,
  cycle: FieldCycleWindow | undefined,
  referenceDate = localReferenceDate(),
) {
  if (!cycle?.inicio || !cycle.fim) return true;
  const limit =
    cycle.status === "ENCERRADO"
      ? cycle.fim
      : referenceDate < cycle.fim
        ? referenceDate
        : cycle.fim;
  const timestamp = String(visit.visitadoEm ?? "");
  const visitDate =
    timestamp.length === 10
      ? timestamp
      : timestamp
        ? recifeDateFormatter.format(new Date(timestamp))
        : String(visit.dataAtividade ?? visit.createdAt ?? "").slice(0, 10);
  return Boolean(visitDate && visitDate >= cycle.inicio && visitDate <= limit);
}

export function latestVisitsByProperty(
  visits: readonly OperationalRecord[],
  keyForVisit: (visit: OperationalRecord) => string = (visit) =>
    String(visit.imovelId ?? ""),
) {
  const latest = new Map<string, OperationalRecord>();
  for (const visit of visits) {
    const key = keyForVisit(visit);
    if (!key) continue;
    const current = latest.get(key);
    const timestamp = String(
      visit.visitadoEm ?? visit.dataAtividade ?? visit.createdAt ?? "",
    );
    const currentTimestamp = String(
      current?.visitadoEm ?? current?.dataAtividade ?? current?.createdAt ?? "",
    );
    if (!current || timestamp >= currentTimestamp) latest.set(key, visit);
  }
  return [...latest.values()];
}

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
  cycles: readonly FieldCycleWindow[];
  defaultCycleId(municipalityId: string): string;
  cycleKeyForId(cycleId: string): string | undefined;
}

/** Read models de campo: filtragem e normalização fora do adapter HTTP. */
export class FieldReadModels {
  private readonly visitIndexesByMunicipality = new Map<string, VisitIndexes>();

  constructor(private readonly ports: FieldReadModelPorts) {}

  invalidateVisitIndexes(municipalityId: string) {
    this.visitIndexesByMunicipality.delete(municipalityId);
  }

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
    const cycle = this.ports.cycles.find(
      (item) =>
        item.id === activeCycleId && item.municipalityId === municipalityId,
    );
    const propertyIds = new Set(properties.map((property) => property.id));
    const visits = this.ports.aceOperations
      .visits({ municipalityId })
      .filter(
        (visit) =>
          propertyIds.has(String(visit.imovelId ?? "")) &&
          (actor?.role !== "AGENTE_CAMPO" || visit.aceId === actor.userId) &&
          String(visit.cicloId ?? this.ports.defaultCycleId(municipalityId)) ===
            activeCycleId &&
          isVisitWithinCycleWindow(visit, cycle),
      );
    return {
      properties,
      assignedProperties,
      visits,
      visitedPropertyIds: new Set(
        latestVisitsByProperty(visits)
          .filter((visit) => visit.acesso === "REALIZADO")
          .map((visit) => String(visit.imovelId ?? "")),
      ),
      cicloId: activeCycleId,
    };
  }

  visitsInCycle(
    visits: readonly OperationalRecord[],
    municipalityId: string,
    cycleId?: string,
  ) {
    const selectedCycleId =
      cycleId ?? this.ports.defaultCycleId(municipalityId);
    const cycle = this.ports.cycles.find(
      (item) =>
        item.id === selectedCycleId && item.municipalityId === municipalityId,
    );
    return visits.filter(
      (visit) =>
        String(visit.cicloId ?? this.ports.defaultCycleId(municipalityId)) ===
          selectedCycleId && isVisitWithinCycleWindow(visit, cycle),
    );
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
    return this.visitIndexes(municipalityId).latestByProperty;
  }

  visitIndexByPropertyAndCycle(municipalityId: string) {
    return this.visitIndexes(municipalityId).byPropertyAndCycle;
  }

  private visitIndexes(municipalityId: string): VisitIndexes {
    const cached = this.visitIndexesByMunicipality.get(municipalityId);
    if (cached) return cached;

    const latestByProperty = new Map<string, OperationalRecord>();
    const byPropertyAndCycle = new Map<
      string,
      Record<string, CycleVisitSummary | null>
    >();
    const cyclesById = new Map(
      this.ports.cycles
        .filter((item) => item.municipalityId === municipalityId)
        .map((cycle) => [cycle.id, cycle]),
    );
    for (const visit of this.ports.aceOperations.visits({ municipalityId })) {
      const cycleId = String(visit.cicloId ?? "");
      const cycle = cyclesById.get(cycleId);
      if (cycle && !isVisitWithinCycleWindow(visit, cycle)) continue;
      const propertyId = String(visit.imovelId ?? "");
      if (!propertyId) continue;
      const current = latestByProperty.get(propertyId);
      const currentDate = String(
        visit.visitadoEm ?? visit.dataAtividade ?? visit.createdAt ?? "",
      );
      const previousDate = String(
        current?.visitadoEm ??
          current?.dataAtividade ??
          current?.createdAt ??
          "",
      );
      if (!current || currentDate >= previousDate)
        latestByProperty.set(propertyId, visit);
      const cycleKey = this.ports.cycleKeyForId(cycleId);
      if (!propertyId || !cycleKey) continue;
      const visitsForProperty = byPropertyAndCycle.get(propertyId) ?? {};
      const previous = visitsForProperty[cycleKey];
      if (
        !previous ||
        currentDate >= String(previous.visitadoEm ?? previous.dataAtividade)
      ) {
        const form = (visit.formulario ?? {}) as Record<string, unknown>;
        visitsForProperty[cycleKey] = {
          id: String(visit.id),
          acesso: visit.acesso as CycleVisitSummary["acesso"],
          situacao: visit.situacao as CycleVisitSummary["situacao"],
          dataAtividade: String(
            visit.dataAtividade ?? currentDate.slice(0, 10),
          ),
          visitadoEm: String(visit.visitadoEm ?? currentDate),
          formulario: {
            depositos: (form.depositos ?? {}) as Record<string, number>,
          },
        };
        byPropertyAndCycle.set(propertyId, visitsForProperty);
      }
    }
    const availableCycles = [...cyclesById.values()];
    for (const [propertyId, visitsForProperty] of byPropertyAndCycle) {
      for (const cycle of availableCycles) {
        const key = this.ports.cycleKeyForId(cycle.id);
        if (key && !(key in visitsForProperty)) visitsForProperty[key] = null;
      }
      byPropertyAndCycle.set(propertyId, visitsForProperty);
    }
    const indexes = { latestByProperty, byPropertyAndCycle };
    this.visitIndexesByMunicipality.set(municipalityId, indexes);
    return indexes;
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
