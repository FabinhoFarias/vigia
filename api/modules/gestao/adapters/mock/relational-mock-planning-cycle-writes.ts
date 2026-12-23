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
    return this.reader.listCycles(municipalityId);
  }
  async ensureCyclesForYear(municipalityId: string, year: number) {
    return this.reader.ensureCyclesForYear(municipalityId, year);
  }
  async findCycle(
    municipalityId: string,
    cycleId: string,
  ): Promise<CycleRecord | null> {
    return this.operations.findCycle(cycleId, municipalityId);
  }
  async createCycle(
    municipalityId: string,
    actorId: string,
    values: CreateCycleInput,
  ): Promise<CycleRecord> {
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
    return this.operations.cycleActions(
      cycleId,
      municipalityId,
    ) as unknown as CycleActionRecord[];
  }
}
