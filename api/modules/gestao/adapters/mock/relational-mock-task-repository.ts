import crypto from "node:crypto";
import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { TaskRepository } from "../../application/task-repository";
import { PersistenceConstraintError } from "../../../../database/mock/relational-memory-database";
import {
  TaskTransitionConflictError,
  type CreateTaskInput,
  type TaskRecord,
  type TaskStatus,
} from "../../domain/task";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };
type TaskResources = {
  cycleId: string;
  title: string;
  description: string;
  originType?: TaskRecord["originType"];
  originId?: string;
};

export class RelationalMockTaskRepository implements TaskRepository {
  constructor(private readonly database: InMemoryMockDatabase) {}

  async list(municipalityId: string): Promise<TaskRecord[]> {
    return this.database.relational
      .findMany<Row>("tarefa", municipalityId)
      .map((row) => this.toRecord(row, municipalityId))
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }

  async create(
    municipalityId: string,
    actorId: string,
    input: CreateTaskInput,
  ): Promise<TaskRecord> {
    const now = new Date().toISOString();
    const cycle = this.database.relational.findById<Row>(
      "ciclo",
      input.cycleId,
      municipalityId,
    );
    if (!cycle)
      throw new PersistenceConstraintError(
        "O ciclo não está disponível nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    const assigneeLinkId = this.userLinkId(municipalityId, input.assigneeId);
    const assignee = this.database.api.usuarios.find(
      (user) => user.id === input.assigneeId,
    );
    if (assignee && assignee.municipalityId !== municipalityId)
      throw new PersistenceConstraintError(
        "O ACE responsável pertence a outra prefeitura.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    if (!assigneeLinkId || !this.isFieldAgent(municipalityId, input.assigneeId))
      throw new PersistenceConstraintError(
        "O ACE responsável não está disponível nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    const creatorLinkId = this.userLinkId(municipalityId, actorId);
    if (!creatorLinkId)
      throw new PersistenceConstraintError(
        "O usuário responsável não está disponível nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    const planningRows = this.database.relational.findMany<Row>(
      "planejamento",
      municipalityId,
      {
        ciclo_id: input.cycleId,
      },
    );
    let targetTerritoryIds: Set<string> | undefined;
    if (input.originType === "TERRITORY_DIVERGENCE" && input.originId) {
      const legacyBlock = input.originId.match(/^(.+)-quarteirao-(\d+)$/);
      if (legacyBlock && legacyBlock[1] !== municipalityId)
        throw new PersistenceConstraintError(
          "A origem da atividade pertence a outra prefeitura.",
          "PERSISTENCE_TENANT_MISMATCH",
          409,
        );
      const territoryId = input.originId.startsWith("quarteirao-")
        ? input.originId.slice("quarteirao-".length)
        : undefined;
      const territoryRows = territoryId
        ? this.database.relational
            .findMany<Row>("unidade_territorial", municipalityId)
            .filter(
              (row) => row.id === territoryId && row.tipo === "QUARTEIRAO",
            )
        : [];
      const legacyBlockNumber = input.originId.match(/^quarteirao-(\d+)$/);
      if (territoryRows.length === 0 && legacyBlockNumber) {
        territoryRows.push(
          ...this.database.relational
            .findMany<Row>("unidade_territorial", municipalityId)
            .filter(
              (row) =>
                row.tipo === "QUARTEIRAO" &&
                String(row.codigo_local).endsWith(`:${legacyBlockNumber[1]}`),
            ),
        );
      }
      targetTerritoryIds = new Set(territoryRows.map((row) => String(row.id)));
    } else if (input.originType === "VISIT_RETURN" && input.originId) {
      const visit = this.database.relational.findById<Row>(
        "visita",
        input.originId,
        municipalityId,
      );
      const propertyId = String(visit?.imovel_id ?? "");
      const property = propertyId
        ? this.database.relational.findById<Row>(
            "imovel",
            propertyId,
            municipalityId,
          )
        : undefined;
      const block = property?.quarteirao_id
        ? this.database.relational.findById<Row>(
            "quarteirao",
            String(property.quarteirao_id),
            municipalityId,
          )
        : undefined;
      const neighborhood = property?.bairro_id
        ? this.database.relational.findById<Row>(
            "bairro",
            String(property.bairro_id),
            municipalityId,
          )
        : undefined;
      if (block && neighborhood)
        targetTerritoryIds = new Set(
          this.database.relational
            .findMany<Row>("unidade_territorial", municipalityId)
            .filter(
              (row) =>
                row.tipo === "QUARTEIRAO" &&
                row.codigo_local ===
                  `${String(neighborhood.codigo)}:${String(block.codigo_numero)}`,
            )
            .map((row) => String(row.id)),
        );
    }
    const targetPlanningIds = targetTerritoryIds
      ? new Set(
          planningRows
            .filter((row) => targetTerritoryIds.has(String(row.territorio_id)))
            .map((row) => String(row.id)),
        )
      : undefined;
    const assignments = this.database.relational
      .findMany<Row>("atribuicao", municipalityId, {
        responsavel_id: assigneeLinkId,
      })
      .filter(
        (row) =>
          planningRows.some(
            (planning) => planning.id === row.planejamento_id,
          ) &&
          (!targetPlanningIds ||
            targetPlanningIds.has(String(row.planejamento_id))),
      );
    if (assignments.length === 0)
      throw new PersistenceConstraintError(
        "O ACE selecionado não tem atribuição territorial ativa nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    if (assignments.length > 1)
      throw new PersistenceConstraintError(
        "A atividade precisa identificar uma atribuição territorial única do ACE.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    const assignment = assignments[0]!;
    if (input.originType && input.originId) {
      const originTable =
        input.originType === "VISIT_RETURN"
          ? "visita"
          : input.originType === "CYCLE_ACTION"
            ? "acao_ciclo"
            : undefined;
      if (originTable) {
        const origin = this.database.relational.findById<Row>(
          originTable,
          input.originId,
          municipalityId,
        );
        if (!origin)
          throw new PersistenceConstraintError(
            "A origem da atividade não foi encontrada nesta prefeitura.",
            "PERSISTENCE_FK_CONFLICT",
            409,
          );
      }
      if (input.originType === "TERRITORY_DIVERGENCE") {
        const territoryId = input.originId.startsWith("quarteirao-")
          ? input.originId.slice("quarteirao-".length)
          : "";
        const territory = this.database.relational.findById<Row>(
          "unidade_territorial",
          territoryId,
          municipalityId,
        );
        if (!territory || territory.tipo !== "QUARTEIRAO")
          throw new PersistenceConstraintError(
            "A origem da atividade não foi encontrada nesta prefeitura.",
            "PERSISTENCE_FK_CONFLICT",
            409,
          );
      }
    }

    const task = await this.database.relational.execute(() => {
      const created = this.database.relational.insert<Row>(
        "tarefa",
        municipalityId,
        {
          id: `tarefa-${crypto.randomUUID()}`,
          prefeitura_id: municipalityId,
          atribuicao_id: assignment.id,
          ...(input.originType === "VISIT_RETURN" && input.originId
            ? { visita_origem_id: input.originId }
            : {}),
          modalidade: input.originType ?? "ATIVIDADE_GERENCIAL",
          prazo: input.dueDate,
          recursos: {
            cycleId: input.cycleId,
            title: input.title,
            description: input.description,
            ...(input.originType ? { originType: input.originType } : {}),
            ...(input.originId ? { originId: input.originId } : {}),
          } satisfies TaskResources,
          prioridade: input.priority,
          estado: "OPEN",
        },
      );
      this.recordEvent(
        municipalityId,
        created.id,
        creatorLinkId,
        "CREATED",
        now,
      );
      return created;
    });
    return this.toRecord(task, municipalityId);
  }

  async transition(input: {
    municipalityId: string;
    taskId: string;
    actorId: string;
    status: TaskStatus;
    note?: string;
  }): Promise<TaskRecord | null> {
    const actorLinkId = this.userLinkId(input.municipalityId, input.actorId);
    if (!actorLinkId)
      throw new PersistenceConstraintError(
        "O usuário não está vinculado a esta prefeitura.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    const existing = this.database.relational.findById<Row>(
      "tarefa",
      input.taskId,
      input.municipalityId,
    );
    if (!existing)
      throw new PersistenceConstraintError(
        "A tarefa não foi encontrada nesta prefeitura.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    const now = new Date().toISOString();
    const updated = await this.database.relational.execute(() => {
      const current = this.database.relational.findById<Row>(
        "tarefa",
        input.taskId,
        input.municipalityId,
      );
      if (!current)
        throw new PersistenceConstraintError(
          "A tarefa não foi encontrada nesta prefeitura.",
          "PERSISTENCE_NOT_FOUND",
          404,
        );
      if (
        (input.status === "AWAITING_APPROVAL" &&
          current.estado !== "OPEN" &&
          current.estado !== "IN_PROGRESS") ||
        ((input.status === "APPROVED" || input.status === "IN_PROGRESS") &&
          current.estado !== "AWAITING_APPROVAL")
      ) {
        throw new TaskTransitionConflictError();
      }
      const task = this.database.relational.update<Row>(
        "tarefa",
        input.taskId,
        input.municipalityId,
        { estado: input.status },
      );
      const eventType =
        input.status === "AWAITING_APPROVAL"
          ? "SUBMITTED_FOR_APPROVAL"
          : input.status === "APPROVED"
            ? "APPROVED"
            : "RETURNED_FOR_ADJUSTMENT";
      this.recordEvent(
        input.municipalityId,
        input.taskId,
        actorLinkId,
        eventType,
        now,
        input.note,
      );
      return task;
    });
    return this.toRecord(updated, input.municipalityId);
  }

  private recordEvent(
    municipalityId: string,
    taskId: string,
    actorLinkId: string,
    type: string,
    occurredAt: string,
    note?: string,
  ) {
    this.database.relational.insert<Row>("evento_tarefa", municipalityId, {
      id: `evento-tarefa-${crypto.randomUUID()}`,
      prefeitura_id: municipalityId,
      tarefa_id: taskId,
      autor_id: actorLinkId,
      tipo: type,
      ocorrido_em: occurredAt,
      motivo: note ?? null,
    });
  }

  private toRecord(row: Row, municipalityId: string): TaskRecord {
    const links = this.database.relational.findMany<Row>(
      "vinculo_usuario",
      municipalityId,
    );
    const userIdFor = (linkId: unknown) =>
      links.find((link) => link.id === linkId)?.usuario_id;
    const assignment = this.database.relational.findById<Row>(
      "atribuicao",
      String(row.atribuicao_id ?? ""),
      municipalityId,
    );
    const assignmentLink = assignment?.responsavel_id;
    const resources =
      row.recursos && typeof row.recursos === "object"
        ? (row.recursos as Partial<TaskResources>)
        : {};
    if (
      typeof resources.cycleId !== "string" ||
      typeof resources.title !== "string" ||
      typeof resources.description !== "string"
    )
      throw new PersistenceConstraintError(
        "A tarefa possui dados obrigatórios incompletos.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    const events = this.database.relational
      .findMany<Row>("evento_tarefa", municipalityId, { tarefa_id: row.id })
      .sort((left, right) =>
        String(left.ocorrido_em).localeCompare(String(right.ocorrido_em)),
      );
    const eventOf = (type: string) =>
      events.find((event) => event.tipo === type);
    const created = eventOf("CREATED");
    const completed = [...events]
      .reverse()
      .find((event) => event.tipo === "SUBMITTED_FOR_APPROVAL");
    const approved = eventOf("APPROVED");
    const returned = [...events]
      .reverse()
      .find((event) => event.tipo === "RETURNED_FOR_ADJUSTMENT");
    const lastEvent = events.at(-1);
    return {
      id: row.id,
      municipalityId,
      cycleId: String(resources.cycleId ?? ""),
      title: resources.title,
      description: resources.description,
      assigneeId: String(userIdFor(assignmentLink) ?? ""),
      createdById: String(userIdFor(created?.autor_id) ?? ""),
      dueDate: String(row.prazo ?? ""),
      priority: row.prioridade as TaskRecord["priority"],
      originType:
        (resources.originType as TaskRecord["originType"]) ?? undefined,
      originId:
        typeof resources.originId === "string" ? resources.originId : undefined,
      status: row.estado as TaskStatus,
      completedAt:
        typeof completed?.ocorrido_em === "string"
          ? completed.ocorrido_em
          : undefined,
      approvedAt:
        typeof approved?.ocorrido_em === "string"
          ? approved.ocorrido_em
          : undefined,
      approvedById:
        typeof userIdFor(approved?.autor_id) === "string"
          ? String(userIdFor(approved?.autor_id))
          : undefined,
      reviewNote:
        typeof returned?.motivo === "string" ? returned.motivo : undefined,
      createdAt: String(created?.ocorrido_em ?? ""),
      updatedAt: String(lastEvent?.ocorrido_em ?? ""),
    };
  }

  private userLinkId(municipalityId: string, userId: string) {
    return this.database.relational
      .findMany<Row>("vinculo_usuario", municipalityId)
      .find((link) => link.usuario_id === userId)?.id;
  }

  private isFieldAgent(municipalityId: string, userId: string) {
    return this.database.api.usuarios.some(
      (user) =>
        user.id === userId &&
        user.municipalityId === municipalityId &&
        user.role === "AGENTE_CAMPO",
    );
  }
}
