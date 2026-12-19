import type { AceOperationsRepository } from "./ace-operations-repository";
import type { FieldVisitRecord, NormalizedFieldVisitRecord } from "./contracts";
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
  latestByProperty: Map<string, FieldVisitRecord>;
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
  visit: FieldVisitRecord,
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
  visits: readonly FieldVisitRecord[],
  keyForVisit: (visit: FieldVisitRecord) => string = (visit) =>
    String(visit.imovelId ?? ""),
) {
  const latest = new Map<string, FieldVisitRecord>();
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
  cycles(municipalityId: string): Promise<readonly FieldCycleWindow[]>;
  defaultCycleId(municipalityId: string): Promise<string>;
  cycleKeyForId(
    cycleId: string,
    municipalityId: string,
  ): Promise<string | undefined>;
}

/** Read models de campo: filtragem e normalização fora do adapter HTTP. */
export class FieldReadModels {
  private readonly visitIndexesByMunicipality = new Map<
    string,
    Promise<VisitIndexes>
  >();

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
    const activeCycleId =
      cycleId ?? (await this.ports.defaultCycleId(municipalityId));
    const cycles = await this.ports.cycles(municipalityId);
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
    const cycle = cycles.find(
      (item) =>
        item.id === activeCycleId && item.municipalityId === municipalityId,
    );
    const propertyIds = new Set(properties.map((property) => property.id));
    const defaultCycleId = await this.ports.defaultCycleId(municipalityId);
    const visits = (
      await this.ports.aceOperations.visits({ municipalityId })
    ).filter(
      (visit) =>
        propertyIds.has(String(visit.imovelId ?? "")) &&
        (actor?.role !== "AGENTE_CAMPO" || visit.aceId === actor.userId) &&
        String(visit.cicloId ?? defaultCycleId) === activeCycleId &&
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

  async visitsInCycle(
    visits: readonly FieldVisitRecord[],
    municipalityId: string,
    cycleId?: string,
  ) {
    const selectedCycleId =
      cycleId ?? (await this.ports.defaultCycleId(municipalityId));
    const cycles = await this.ports.cycles(municipalityId);
    const cycle = cycles.find(
      (item) =>
        item.id === selectedCycleId && item.municipalityId === municipalityId,
    );
    return visits.filter(
      (visit) =>
        String(visit.cicloId ?? selectedCycleId) === selectedCycleId &&
        isVisitWithinCycleWindow(visit, cycle),
    );
  }

  normalizeVisit(visit: FieldVisitRecord | null) {
    if (!visit) return null;
    const createdAt = String(visit.createdAt ?? new Date().toISOString());
    const sync = visit.operacaoSync;
    return {
      ...visit,
      dataAtividade: String(visit.dataAtividade ?? createdAt.slice(0, 10)),
      formulario: (visit.formulario ?? {}) as Record<string, unknown>,
      operacaoSync: {
        operationUuid: String(sync?.operationUuid ?? visit.id),
        status:
          sync?.status ??
          (visit.status === "SINCRONIZADO" ? "RECEBIDA" : "PENDENTE"),
        recebidaEm:
          sync?.recebidaEm ??
          (visit.status === "SINCRONIZADO" ? createdAt : null),
      },
    } satisfies NormalizedFieldVisitRecord;
  }

  async latestVisitIndexByProperty(municipalityId: string) {
    return (await this.visitIndexes(municipalityId)).latestByProperty;
  }

  async visitIndexByPropertyAndCycle(municipalityId: string) {
    return (await this.visitIndexes(municipalityId)).byPropertyAndCycle;
  }

  private visitIndexes(municipalityId: string): Promise<VisitIndexes> {
    const cached = this.visitIndexesByMunicipality.get(municipalityId);
    if (cached) return cached;

    const indexes = this.buildVisitIndexes(municipalityId).catch((error) => {
      this.visitIndexesByMunicipality.delete(municipalityId);
      throw error;
    });
    this.visitIndexesByMunicipality.set(municipalityId, indexes);
    return indexes;
  }

  private async buildVisitIndexes(
    municipalityId: string,
  ): Promise<VisitIndexes> {
    const latestByProperty = new Map<string, FieldVisitRecord>();
    const byPropertyAndCycle = new Map<
      string,
      Record<string, CycleVisitSummary | null>
    >();
    const cycles = await this.ports.cycles(municipalityId);
    const cyclesById = new Map(
      cycles
        .filter((item) => item.municipalityId === municipalityId)
        .map((cycle) => [cycle.id, cycle]),
    );
    for (const visit of await this.ports.aceOperations.visits({
      municipalityId,
    })) {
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
      const cycleKey = await this.ports.cycleKeyForId(cycleId, municipalityId);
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
        const key = await this.ports.cycleKeyForId(cycle.id, municipalityId);
        if (key && !(key in visitsForProperty)) visitsForProperty[key] = null;
      }
      byPropertyAndCycle.set(propertyId, visitsForProperty);
    }
    const indexes = { latestByProperty, byPropertyAndCycle };
    return indexes;
  }

  async visitBelongsToActor(
    visitId: string,
    actor: FieldActor,
    isInScope: (property: FieldProperty) => boolean,
  ) {
    const visit = await this.ports.aceOperations.visit(
      visitId,
      actor.municipalityId,
    );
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
