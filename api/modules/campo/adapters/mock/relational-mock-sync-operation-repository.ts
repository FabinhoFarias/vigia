import crypto from "node:crypto";
import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { IdempotentResult } from "../../../../core/application/ports/idempotency";
import type {
  SynchronizeOperationInput,
  SyncOperationRecord,
} from "../../application/contracts";
import { PersistenceConstraintError } from "../../../../database/mock/relational-memory-database";
import type { SyncOperationRepository } from "../../application/sync-operation-repository";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };
const now = () => new Date().toISOString();

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

function fingerprint(value: unknown): string {
  return crypto.createHash("sha256").update(stableJson(value)).digest("hex");
}

function toSynchronizationRecord(row: Row): SyncOperationRecord {
  return {
    id: row.id,
    municipalityId: row.prefeitura_id,
    ...(typeof row.tipo === "string" ? { tipo: row.tipo } : {}),
    ...(typeof row.entidade === "string" ? { entidade: row.entidade } : {}),
    ...(typeof row.operation_uuid === "string"
      ? { operationUuid: row.operation_uuid }
      : {}),
    ...(typeof row.registro_id === "string"
      ? { registroId: row.registro_id }
      : {}),
    ...(typeof row.cicloId === "string"
      ? { cicloId: row.cicloId }
      : typeof row.ciclo_id === "string"
        ? { cicloId: row.ciclo_id }
        : {}),
    ...(typeof row.userId === "string" ? { userId: row.userId } : {}),
    ...(Array.isArray(row.secretariaIds)
      ? {
          secretariaIds: row.secretariaIds.filter(
            (id): id is string => typeof id === "string",
          ),
        }
      : {}),
    ...(Array.isArray(row.unidadeIds)
      ? {
          unidadeIds: row.unidadeIds.filter(
            (id): id is string => typeof id === "string",
          ),
        }
      : {}),
    ...(row.payload &&
    typeof row.payload === "object" &&
    !Array.isArray(row.payload)
      ? { payload: row.payload as Record<string, unknown> }
      : {}),
    ...(row.status === "PENDENTE" ||
    row.status === "ENVIANDO" ||
    row.status === "SINCRONIZADO" ||
    row.status === "CONFLITO" ||
    row.status === "REJEITADO"
      ? { status: row.status }
      : {}),
    ...(typeof row.visita_id === "string" ? { visitId: row.visita_id } : {}),
    ...(typeof row.synchronizedAt === "string"
      ? { synchronizedAt: row.synchronizedAt }
      : {}),
  };
}

export class RelationalMockSyncOperationRepository
  implements SyncOperationRepository
{
  constructor(private readonly database: InMemoryMockDatabase) {}

  async synchronize(
    operationUuid: string,
    payload: SynchronizeOperationInput,
    municipalityId: string,
  ): Promise<IdempotentResult<SyncOperationRecord>> {
    return this.database.relational.executeForTenant(municipalityId, () => {
      const db = this.database.relational;
      const actorId = String(payload.userId ?? "");
      const actor = db.findMany<Row>("vinculo_usuario", municipalityId, {
        usuario_id: actorId,
      })[0];
      if (!actor)
        throw new PersistenceConstraintError(
          "Usuário não possui vínculo nesta prefeitura.",
          "PERSISTENCE_FK_CONFLICT",
          409,
        );

      const payloadFingerprint = fingerprint(payload);
      const existing = db.findMany<Row>("sync_operacoes", municipalityId, {
        operation_uuid: operationUuid,
      })[0];
      if (existing)
        return {
          outcome:
            existing.autor_id === actor.id &&
            existing.payload_fingerprint === payloadFingerprint
              ? ("replayed" as const)
              : ("conflict" as const),
          record: toSynchronizationRecord(existing),
        };

      const targetId = String(payload.registroId ?? "");
      const visit = targetId
        ? db.findById<Row>("visita", targetId, municipalityId)
        : null;
      const timestamp = now();
      const row = db.insert("sync_operacoes", municipalityId, {
        ...payload,
        id: `sync:${municipalityId}:${operationUuid}`,
        prefeitura_id: municipalityId,
        operation_uuid: operationUuid,
        autor_id: actor.id,
        ...(visit ? { visita_id: visit.id } : {}),
        entidade: payload.entidade ?? payload.tipo ?? "OPERACAO",
        registro_id: payload.registroId ?? null,
        estado: "SINCRONIZADO",
        status: "SINCRONIZADO",
        payload_fingerprint: payloadFingerprint,
        synchronizedAt: timestamp,
        ocorrido_em: timestamp,
      });
      return {
        outcome: "created" as const,
        record: toSynchronizationRecord(row),
      };
    });
  }

  async findByOperationUuid(
    operationUuid: string,
    municipalityId: string,
  ): Promise<SyncOperationRecord | null> {
    const row = this.database.relational.findMany<Row>(
      "sync_operacoes",
      municipalityId,
      { operation_uuid: operationUuid },
    )[0];
    return row ? toSynchronizationRecord(row) : null;
  }

  async list(municipalityId: string): Promise<readonly SyncOperationRecord[]> {
    return this.database.relational
      .findMany<Row>("sync_operacoes", municipalityId)
      .map(toSynchronizationRecord);
  }
}
