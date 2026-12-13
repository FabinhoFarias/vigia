import type { AceOperationsRepository } from "../../../application/ports/outbound/ace-operations-repository";
import {
  InMemoryAceOperationsStore,
  type AceMemoryStoreSeed,
} from "../../../../database/mock/stores/ace-memory-store";
import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import { PersistenceConstraintError } from "../../../../database/mock/relational-memory-database";

/** Adapter de operações ACE. Cada instância tem estado independente. */
export class InMemoryAceOperationsRepository
  extends InMemoryAceOperationsStore
  implements AceOperationsRepository
{
  constructor(
    seed: AceMemoryStoreSeed = {},
    private readonly database?: InMemoryMockDatabase,
  ) {
    super(seed);
  }

  override async upsertAssignment(
    payload: Record<string, unknown>,
    municipalityId: string,
  ) {
    const relational = this.database?.relational;
    if (!relational) return super.upsertAssignment(payload, municipalityId);

    const blockNumber = Number(
      String(payload.quarteiraoId ?? "").match(/(\d+)$/)?.[1],
    );
    if (!Number.isInteger(blockNumber) || blockNumber < 1)
      throw new PersistenceConstraintError(
        "O quarteirão informado não possui um número válido.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );

    const territoryIds = new Set(
      relational
        .findMany("unidade_territorial", municipalityId)
        .filter(
          (territory) =>
            territory.tipo === "QUARTEIRAO" &&
            String(territory.codigo_local).endsWith(`:${blockNumber}`),
        )
        .map((territory) => territory.id),
    );
    const plans = relational
      .findMany("planejamento", municipalityId, {
        ciclo_id: String(payload.cicloId),
      })
      .filter((plan) => territoryIds.has(String(plan.territorio_id)));

    // O identificador público do mock representa o número do quarteirão.
    // Se o mesmo número existir em mais de um bairro, todas as projeções
    // pertencentes a esse número recebem a mesma atribuição cadastrada.
    const aceLinkId =
      payload.aceId === null
        ? null
        : relational
            .findMany("vinculo_usuario", municipalityId)
            .find((link) => link.usuario_id === payload.aceId)?.id;
    if (payload.aceId !== null && !aceLinkId)
      throw new PersistenceConstraintError(
        "O ACE informado não possui vínculo ativo nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );

    await relational.execute(() => {
      for (const plan of plans) {
        const assignments = relational.findMany("atribuicao", municipalityId, {
          planejamento_id: plan.id,
        });
        if (aceLinkId) {
          const existing = assignments[0];
          if (existing) {
            relational.update("atribuicao", existing.id, municipalityId, {
              responsavel_id: aceLinkId,
            });
            for (const duplicate of assignments.slice(1))
              relational.delete("atribuicao", duplicate.id, municipalityId);
          } else {
            const assignmentId = `atribuicao:${plan.id}:${String(payload.aceId)}`;
            relational.insert("atribuicao", municipalityId, {
              id: assignmentId,
              prefeitura_id: municipalityId,
              planejamento_id: String(plan.id),
              responsavel_id: aceLinkId,
            });
          }
        } else {
          for (const assignment of assignments)
            relational.delete("atribuicao", assignment.id, municipalityId);
        }
      }
    });
    return super.upsertAssignment(payload, municipalityId);
  }
}
