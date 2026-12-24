import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { CycleRecord } from "../../domain/cycle";
import type { PlanningCycleRepository } from "../../application/planning-cycle-repository";
import type {
  CreateCycleActionInput,
  CreateCycleInput,
  CycleActionRecord,
  UpdateCycleInput,
} from "../../application/planning-contracts";
import { RelationalMockPlanningCycleRepository } from "./relational-mock-planning-cycle-repository";
import { RelationalOperationalWorkflowStore } from "../../../../database/mock/relational-operational-workflow-store";
import {
  PersistenceConstraintError,
  requireMunicipalityScope,
} from "../../../../database/mock/relational-memory-database";

function requireCycleId(cycleId: string) {
  if (typeof cycleId !== "string" || !cycleId.trim())
    throw new PersistenceConstraintError(
      "O identificador do ciclo é obrigatório.",
      "PERSISTENCE_CHECK_CONFLICT",
      400,
    );
  return cycleId;
}

function normalizeStatus(value: unknown): CycleRecord["status"] {
  return value === "ATIVO" || value === "ENCERRADO" ? value : "PLANEJADO";
}

export class RelationalMockPlanningCycleWrites
  implements PlanningCycleRepository
{
  private readonly reader: RelationalMockPlanningCycleRepository;
  private readonly operations: RelationalOperationalWorkflowStore;
  constructor(database: InMemoryMockDatabase) {
    this.reader = new RelationalMockPlanningCycleRepository(database);
    this.operations = new RelationalOperationalWorkflowStore(database);
  }
  async listCycles(municipalityId: string) {
    return this.reader.listCycles(requireMunicipalityScope(municipalityId));
  }
  async ensureCyclesForYear(municipalityId: string, year: number) {
    const scope = requireMunicipalityScope(municipalityId);
    if (!Number.isInteger(year) || year < 1900 || year > 9999)
      throw new PersistenceConstraintError(
        "O ano do ciclo é inválido.",
        "PERSISTENCE_CHECK_CONFLICT",
        400,
      );
    return this.reader.ensureCyclesForYear(scope, year);
  }
  async findCycle(
    municipalityId: string,
    cycleId: string,
  ): Promise<CycleRecord | null> {
    return this.operations.findCycle(
      requireCycleId(cycleId),
      requireMunicipalityScope(municipalityId),
    );
  }
  async createCycle(
    municipalityId: string,
    actorId: string,
    values: CreateCycleInput,
  ): Promise<CycleRecord> {
    requireMunicipalityScope(municipalityId);
    if (typeof actorId !== "string" || !actorId.trim())
      throw new PersistenceConstraintError(
        "O autor do ciclo é obrigatório.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    const created = (await this.operations.createCycle(
      { ...values },
      municipalityId,
      actorId,
    )) as Record<string, unknown>;
    return {
      ...created,
      id: String(created.id),
      municipalityId,
      nome: String(created.nome ?? values.nome ?? ""),
      inicio: String(created.inicio ?? values.inicio ?? ""),
      fim: String(created.fim ?? values.fim ?? ""),
      status: normalizeStatus(created.status),
      atividades: Array.isArray(created.atividades)
        ? created.atividades.map(String)
        : Array.isArray(values.modalidades)
          ? values.modalidades.map(String)
          : [],
    };
  }
  async updateCycle(
    municipalityId: string,
    cycleId: string,
    values: UpdateCycleInput,
  ): Promise<CycleRecord | null> {
    requireCycleId(cycleId);
    requireMunicipalityScope(municipalityId);
    return (await this.operations.updateCycle(
      cycleId,
      { ...values },
      municipalityId,
    )) as unknown as CycleRecord;
  }
  async publishCycle(
    municipalityId: string,
    cycleId: string,
  ): Promise<CycleRecord | null> {
    requireCycleId(cycleId);
    requireMunicipalityScope(municipalityId);
    return (await this.operations.publishCycle(
      cycleId,
      municipalityId,
    )) as unknown as CycleRecord;
  }
  async addCycleAction(
    municipalityId: string,
    cycleId: string,
    actorId: string,
    values: CreateCycleActionInput,
  ): Promise<CycleActionRecord> {
    requireCycleId(cycleId);
    requireMunicipalityScope(municipalityId);
    if (typeof actorId !== "string" || !actorId.trim())
      throw new PersistenceConstraintError(
        "O autor da ação do ciclo é obrigatório.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    return this.operations.addCycleAction(
      cycleId,
      { ...values },
      municipalityId,
      actorId,
    ) as unknown as CycleActionRecord;
  }
  async listCycleActions(
    municipalityId: string,
    cycleId: string,
  ): Promise<readonly CycleActionRecord[]> {
    requireCycleId(cycleId);
    requireMunicipalityScope(municipalityId);
    return this.operations.cycleActions(
      cycleId,
      municipalityId,
    ) as unknown as CycleActionRecord[];
  }
}
