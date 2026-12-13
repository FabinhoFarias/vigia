import type {
  AceOperations,
  MunicipalCatalogOperations,
  WorkflowOperations,
} from "../ports/inbound/municipal-operations";
import type { AceOperationsRepository } from "../ports/outbound/ace-operations-repository";
import type { MunicipalCatalogRepository } from "../ports/outbound/municipal-catalog-repository";
import type { WorkflowRepository } from "../ports/outbound/workflow-repository";
import { Cycle, type CycleRecord } from "../../domain/planning/cycle";
import { Visit } from "../../domain/field-operations/visit";
import { StockProduct } from "../../domain/inventory/stock-product";
import { DomainError } from "../../domain/shared/domain-error";

/** Casos de uso para leitura dos catálogos e referências municipais. */
export class MunicipalCatalogUseCases<
  TUser,
  TTerritory,
  TCycle extends { id: string; municipalityId: string; inicio: string },
  TSample,
  TStock,
  TOrganization,
  TLocationEvent,
  TMapBounds,
> implements
    MunicipalCatalogOperations<
      TUser,
      TTerritory,
      TCycle,
      TSample,
      TStock,
      TOrganization,
      TLocationEvent,
      TMapBounds
    >
{
  constructor(
    private readonly repository: MunicipalCatalogRepository<
      TUser,
      TTerritory,
      TCycle,
      TSample,
      TStock,
      TOrganization,
      TLocationEvent,
      TMapBounds
    >,
  ) {}

  users() {
    return this.repository.users();
  }
  territories() {
    return this.repository.territories();
  }
  cycles() {
    return this.repository.cycles();
  }
  samples() {
    return this.repository.samples();
  }
  stock() {
    return this.repository.stock();
  }
  organizations() {
    return this.repository.organizations();
  }
  locationEvents() {
    return this.repository.locationEvents();
  }
  mapBounds(municipalityId: string) {
    return this.repository.mapBounds(municipalityId);
  }
  secretaryForUnit(unitId: string) {
    return this.repository.secretaryForUnit(unitId);
  }
  unitScopeForTerritory(municipalityId: string, zone: string | undefined) {
    return this.repository.unitScopeForTerritory(municipalityId, zone);
  }
  ensureCyclesForYear(municipalityId: string, year: number): TCycle[] {
    const periods = [
      [1, "janeiro–fevereiro", "01-01", `02-${new Date(year, 2, 0).getDate()}`],
      [2, "março–abril", "03-01", "04-30"],
      [3, "maio–junho", "05-01", "06-30"],
      [4, "julho–agosto", "07-01", "08-31"],
      [5, "setembro–outubro", "09-01", "10-31"],
      [6, "novembro–dezembro", "11-01", "12-31"],
    ] as const;
    const today = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "America/Recife",
    }).format(new Date());

    for (const [number, label, start, end] of periods) {
      const inicio = `${year}-${start}`;
      if (
        this.repository
          .cycles()
          .some(
            (cycle) =>
              cycle.municipalityId === municipalityId &&
              cycle.inicio === inicio,
          )
      ) {
        continue;
      }
      const fim = `${year}-${end}`;
      const status =
        today >= inicio && today <= fim
          ? "ATIVO"
          : today > fim
            ? "ENCERRADO"
            : "PLANEJADO";
      this.repository.addCycle({
        id: `${municipalityId}-ciclo-${year}-${number}`,
        municipalityId,
        nome: `${label} / ${year}`,
        inicio,
        fim,
        atividades: [],
        status,
      } as unknown as TCycle);
    }

    return this.repository
      .cycles()
      .filter(
        (cycle) =>
          cycle.municipalityId === municipalityId &&
          cycle.inicio.startsWith(`${year}-`),
      )
      .sort((left, right) => left.inicio.localeCompare(right.inicio));
  }
}

/** Casos de uso das operações persistentes de campo do ACE. */
export class AceOperationUseCases implements AceOperations {
  constructor(private readonly repository: AceOperationsRepository) {}
  createVisit(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
    operationUuid: string,
  ) {
    const dataAtividade =
      typeof payload.dataAtividade === "string"
        ? payload.dataAtividade
        : new Intl.DateTimeFormat("sv-SE", {
            timeZone: "America/Recife",
          }).format(new Date());
    const visit = Visit.rehydrate({
      id: operationUuid,
      municipalityId,
      propertyId: String(payload.imovelId ?? ""),
      cycleId: String(payload.cicloId ?? ""),
      aceId: userId,
      outcome: (payload.acesso ?? "REALIZADO") as
        | "REALIZADO"
        | "RECUSA"
        | "FECHADO",
      attemptDates: [dataAtividade],
    });
    return this.repository.createVisit(
      {
        ...payload,
        acesso: visit.outcome,
        dataAtividade,
        datasTentativas: [...visit.attemptDates],
      },
      userId,
      municipalityId,
      operationUuid,
    );
  }
  visit(...args: Parameters<AceOperationsRepository["visit"]>) {
    return this.repository.visit(...args);
  }
  visitsByProperty(
    ...args: Parameters<AceOperationsRepository["visitsByProperty"]>
  ) {
    return this.repository.visitsByProperty(...args);
  }
  visitsByAce(...args: Parameters<AceOperationsRepository["visitsByAce"]>) {
    return this.repository.visitsByAce(...args);
  }
  visits(...args: Parameters<AceOperationsRepository["visits"]>) {
    return this.repository.visits(...args);
  }
  latestVisit(...args: Parameters<AceOperationsRepository["latestVisit"]>) {
    return this.repository.latestVisit(...args);
  }
  createOccurrence(
    ...args: Parameters<AceOperationsRepository["createOccurrence"]>
  ) {
    return this.repository.createOccurrence(...args);
  }
  occurrences(...args: Parameters<AceOperationsRepository["occurrences"]>) {
    return this.repository.occurrences(...args);
  }
  createAttachment(
    ...args: Parameters<AceOperationsRepository["createAttachment"]>
  ) {
    return this.repository.createAttachment(...args);
  }
  attachments(...args: Parameters<AceOperationsRepository["attachments"]>) {
    return this.repository.attachments(...args);
  }
  createReturn(...args: Parameters<AceOperationsRepository["createReturn"]>) {
    return this.repository.createReturn(...args);
  }
  returns(...args: Parameters<AceOperationsRepository["returns"]>) {
    return this.repository.returns(...args);
  }
  upsertAssignment(
    ...args: Parameters<AceOperationsRepository["upsertAssignment"]>
  ) {
    return this.repository.upsertAssignment(...args);
  }
  assignments(...args: Parameters<AceOperationsRepository["assignments"]>) {
    return this.repository.assignments(...args);
  }
  synchronize(...args: Parameters<AceOperationsRepository["synchronize"]>) {
    return this.repository.synchronize(...args);
  }
  synchronization(
    ...args: Parameters<AceOperationsRepository["synchronization"]>
  ) {
    return this.repository.synchronization(...args);
  }
  synchronizations(
    ...args: Parameters<AceOperationsRepository["synchronizations"]>
  ) {
    return this.repository.synchronizations(...args);
  }
}

/** Casos de uso dos fluxos persistentes de planejamento, estoque e saneamento. */
export class WorkflowUseCases implements WorkflowOperations {
  constructor(private readonly repository: WorkflowRepository) {}
  createCycle(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ) {
    Cycle.rehydrate({
      id: "rascunho",
      municipalityId,
      nome: String(values.nome ?? ""),
      inicio: String(values.inicio ?? ""),
      fim: String(values.fim ?? ""),
      status: "PLANEJADO",
      atividades: Array.isArray(values.modalidades)
        ? values.modalidades.map(String)
        : [],
    });
    return this.repository.createCycle(values, municipalityId, actorId);
  }
  updateCycle(
    cycleId: string,
    values: Record<string, unknown>,
    municipalityId: string,
  ) {
    const stored = this.repository.findCycle(cycleId, municipalityId);
    if (!stored) return null;
    try {
      const cycle = Cycle.rehydrate(
        normalizeCycleRecord(stored, municipalityId),
      );
      cycle.update({
        ...(typeof values.nome === "string" ? { nome: values.nome } : {}),
        ...(typeof values.inicio === "string" ? { inicio: values.inicio } : {}),
        ...(typeof values.fim === "string" ? { fim: values.fim } : {}),
        ...(Array.isArray(values.modalidades)
          ? { atividades: values.modalidades.map(String) }
          : {}),
      });
      return this.repository.updateCycle(
        cycleId,
        { ...values, ...cycle.toRecord(), modalidades: cycle.atividades },
        municipalityId,
      );
    } catch (error) {
      if (error instanceof DomainError) return null;
      throw error;
    }
  }
  publishCycle(cycleId: string, municipalityId: string) {
    const stored = this.repository.findCycle(cycleId, municipalityId);
    if (!stored) return null;
    try {
      const cycle = Cycle.rehydrate(
        normalizeCycleRecord(stored, municipalityId),
      );
      cycle.publish();
      return this.repository.publishCycle(cycleId, municipalityId);
    } catch (error) {
      if (error instanceof DomainError) return null;
      throw error;
    }
  }
  addCycleAction(...args: Parameters<WorkflowRepository["addCycleAction"]>) {
    return this.repository.addCycleAction(...args);
  }
  cycleActions(...args: Parameters<WorkflowRepository["cycleActions"]>) {
    return this.repository.cycleActions(...args);
  }
  createExternalSample(
    ...args: Parameters<WorkflowRepository["createExternalSample"]>
  ) {
    return this.repository.createExternalSample(...args);
  }
  samples(...args: Parameters<WorkflowRepository["samples"]>) {
    return this.repository.samples(...args);
  }
  receiveSample(...args: Parameters<WorkflowRepository["receiveSample"]>) {
    return this.repository.receiveSample(...args);
  }
  startSampleAnalysis(
    ...args: Parameters<WorkflowRepository["startSampleAnalysis"]>
  ) {
    return this.repository.startSampleAnalysis(...args);
  }
  completeSampleAnalysis(
    ...args: Parameters<WorkflowRepository["completeSampleAnalysis"]>
  ) {
    return this.repository.completeSampleAnalysis(...args);
  }
  recordStockMovement(
    product: Record<string, unknown>,
    input: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ) {
    try {
      const stock = StockProduct.rehydrate({
        id: String(product.id ?? ""),
        municipalityId: String(product.municipalityId ?? municipalityId),
        secretariaId:
          typeof product.secretariaId === "string"
            ? product.secretariaId
            : undefined,
        unidadeId:
          typeof product.unidadeId === "string" ? product.unidadeId : undefined,
        nome: String(product.nome ?? ""),
        saldo: Number(product.saldo ?? 0),
        unidade: String(product.unidade ?? ""),
      });
      stock.move(
        input.tipo as "ENTRADA" | "SAIDA" | "AJUSTE",
        Number(input.quantidade),
      );
    } catch (error) {
      if (error instanceof DomainError) return null;
      throw error;
    }
    return this.repository.recordStockMovement(
      product,
      input,
      municipalityId,
      actorId,
    );
  }
  stockMovements(...args: Parameters<WorkflowRepository["stockMovements"]>) {
    return this.repository.stockMovements(...args);
  }
  createSanitationOccurrence(
    ...args: Parameters<WorkflowRepository["createSanitationOccurrence"]>
  ) {
    return this.repository.createSanitationOccurrence(...args);
  }
  sanitationRows(...args: Parameters<WorkflowRepository["sanitationRows"]>) {
    return this.repository.sanitationRows(...args);
  }
  updateSanitationStatus(
    ...args: Parameters<WorkflowRepository["updateSanitationStatus"]>
  ) {
    return this.repository.updateSanitationStatus(...args);
  }
}

function normalizeCycleRecord(
  record: CycleRecord,
  municipalityId: string,
): CycleRecord {
  const activities = Array.isArray(record.atividades)
    ? record.atividades.map(String)
    : Array.isArray(record.modalidades)
      ? record.modalidades.map(String)
      : [];
  return {
    ...record,
    id: String(record.id),
    municipalityId,
    nome: String(record.nome ?? ""),
    inicio: String(record.inicio ?? ""),
    fim: String(record.fim ?? ""),
    status: String(record.status ?? "PLANEJADO"),
    atividades: activities,
  };
}
