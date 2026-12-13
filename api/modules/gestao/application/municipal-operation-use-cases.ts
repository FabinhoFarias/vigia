import type {
  AceOperations,
  MunicipalCatalogOperations,
  WorkflowOperations,
} from "./municipal-operations";
import type { WorkflowRepository } from "./workflow-repository";
import { Cycle, type CycleRecord } from "../domain/cycle";
import { DomainError } from "../../../core/domain/domain-error";
import { isIsoDate } from "../../../core/domain/iso-date";

/** Port local de leitura/escrita que gestão precisa para seus fluxos. */
interface AceOperationsRepository {
  createVisit(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
    operationUuid: string,
  ): {
    outcome: "created" | "replayed" | "conflict";
    record: import("../../../core/domain/operational-record").OperationalRecord;
  };
  visit(
    id: string,
    municipalityId: string,
  ): import("../../../core/domain/operational-record").OperationalRecord | null;
  visitsByProperty(
    propertyId: string,
    municipalityId: string,
  ): import("../../../core/domain/operational-record").OperationalRecord[];
  visitsByAce(
    aceId: string,
    municipalityId: string,
  ): import("../../../core/domain/operational-record").OperationalRecord[];
  visits(filters: {
    aceId?: string;
    propertyId?: string;
    municipalityId: string;
  }): import("../../../core/domain/operational-record").OperationalRecord[];
  latestVisit(
    propertyId: string,
    municipalityId: string,
  ): import("../../../core/domain/operational-record").OperationalRecord | null;
  createOccurrence(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): import("../../../core/domain/operational-record").OperationalRecord | null;
  occurrences(
    visitId: string | undefined,
    municipalityId: string,
  ): import("../../../core/domain/operational-record").OperationalRecord[];
  createAttachment(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): import("../../../core/domain/operational-record").OperationalRecord | null;
  attachments(
    visitId: string,
    municipalityId: string,
  ): import("../../../core/domain/operational-record").OperationalRecord[];
  createReturn(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
  ): import("../../../core/domain/operational-record").OperationalRecord;
  returns(filters: {
    aceId?: string;
    propertyId?: string;
    cicloId?: string;
    municipalityId: string;
  }): import("../../../core/domain/operational-record").OperationalRecord[];
  upsertAssignment(
    payload: Record<string, unknown>,
    municipalityId: string,
  ):
    | import("../../../core/domain/operational-record").OperationalRecord
    | Promise<
        import("../../../core/domain/operational-record").OperationalRecord
      >;
  assignments(
    aceId: string | undefined,
    municipalityId: string,
  ): import("../../../core/domain/operational-record").OperationalRecord[];
  synchronize(
    operationUuid: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): {
    outcome: "created" | "replayed" | "conflict";
    record: import("../../../core/domain/operational-record").OperationalRecord;
  };
  synchronization(
    operationUuid: string,
    municipalityId: string,
  ): import("../../../core/domain/operational-record").OperationalRecord | null;
  synchronizations(
    municipalityId: string,
  ): import("../../../core/domain/operational-record").OperationalRecord[];
}
interface MunicipalCatalogRepository<
  TUser,
  TTerritory,
  TCycle extends { id: string; municipalityId: string; inicio: string },
  TSample,
  TStock,
  TOrganization,
  TLocationEvent,
  TMapBounds,
> {
  users(): readonly TUser[];
  territories(): readonly TTerritory[];
  cycles(): readonly TCycle[];
  samples(): readonly TSample[];
  stock(): readonly TStock[];
  organizations(): readonly TOrganization[];
  locationEvents(): readonly TLocationEvent[];
  mapBounds(municipalityId: string): TMapBounds | null;
  secretaryForUnit(unitId: string): string | undefined;
  unitScopeForTerritory(
    municipalityId: string,
    zone: string | undefined,
  ): string | null;
  addCycle(cycle: TCycle): void;
}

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
    const outcome = String(payload.acesso ?? "REALIZADO");
    if (
      !municipalityId.trim() ||
      !String(payload.imovelId ?? "").trim() ||
      !String(payload.cicloId ?? "").trim() ||
      !userId.trim()
    )
      throw new DomainError(
        "A visita precisa identificar prefeitura, imóvel e ciclo.",
        "VISIT_CONTEXT_REQUIRED",
      );
    if (
      !(
        outcome === "REALIZADO" ||
        outcome === "RECUSA" ||
        outcome === "FECHADO"
      )
    )
      throw new DomainError(
        "O resultado da visita não é reconhecido.",
        "VISIT_OUTCOME_INVALID",
      );
    if (!isIsoDate(dataAtividade))
      throw new DomainError(
        "A data da tentativa deve usar AAAA-MM-DD.",
        "VISIT_ATTEMPT_DATE_INVALID",
      );
    const visit = { outcome, attemptDates: [dataAtividade] };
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
      const kind = String(input.tipo ?? "");
      const quantity = Number(input.quantidade);
      const balance = Number(product.saldo ?? 0);
      if (
        !String(product.id ?? "").trim() ||
        !String(product.nome ?? "").trim() ||
        !String(product.unidade ?? "").trim()
      )
        throw new DomainError(
          "Produto, prefeitura e unidade de estoque são obrigatórios.",
          "STOCK_PRODUCT_FIELDS_REQUIRED",
        );
      if (!Number.isFinite(balance) || balance < 0)
        throw new DomainError(
          "O saldo inicial não pode ser negativo.",
          "STOCK_BALANCE_INVALID",
        );
      if (!(kind === "ENTRADA" || kind === "SAIDA" || kind === "AJUSTE"))
        throw new DomainError(
          "O tipo de movimentação não é válido.",
          "STOCK_MOVEMENT_KIND_INVALID",
        );
      if (
        !Number.isFinite(quantity) ||
        (kind === "AJUSTE" ? quantity < 0 : quantity <= 0)
      )
        throw new DomainError(
          "A quantidade movimentada deve ser positiva.",
          "STOCK_QUANTITY_INVALID",
        );
      const next =
        kind === "ENTRADA"
          ? balance + quantity
          : kind === "SAIDA"
            ? balance - quantity
            : quantity;
      if (next < 0)
        throw new DomainError(
          "O estoque não pode ficar negativo.",
          "STOCK_INSUFFICIENT_BALANCE",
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
