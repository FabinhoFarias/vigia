import { createHash, randomUUID } from "node:crypto";
import type { IdempotentResult } from "../../core/application/ports/idempotency";
import type {
  SynchronizeOperationInput,
  SyncOperationRecord,
} from "../../modules/campo/application/contracts";
import type { SyncOperationRepository } from "../../modules/campo/application/sync-operation-repository";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
} from "../prisma/prisma-client";
import { prismaFindMany, prismaModel } from "../prisma/prisma-operations";
import { PrismaPersistenceError } from "../prisma/prisma-errors";

type Row = Record<string, unknown>;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function invalid(message: string): never {
  throw new PrismaPersistenceError(message, "PERSISTENCE_CHECK_CONFLICT", 409);
}

function uuid(value: string, label: string): string {
  if (!uuidPattern.test(value))
    return invalid(`${label} precisa ser um UUID válido.`);
  return value;
}

function stableJson(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object")
    return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
    .join(",")}}`;
}

function fingerprint(value: unknown): string {
  return createHash("sha256").update(stableJson(value)).digest("hex");
}

function requiredText(row: Row, key: string): string {
  const value = row[key];
  if (typeof value !== "string" || !value.trim())
    return invalid(`O campo persistido ${key} está ausente ou inválido.`);
  return value;
}

function responseObject(row: Row): Record<string, unknown> {
  const value = row.resposta;
  if (value === null || value === undefined) return {};
  if (typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
  return invalid("A resposta persistida da sincronização é inválida.");
}

function publicStatus(value: unknown): SyncOperationRecord["status"] {
  switch (value) {
    case "RECEBIDA":
    case "PENDENTE":
    case "PROCESSANDO":
      return "PENDENTE";
    case "SINCRONIZADA":
      return "SINCRONIZADO";
    case "REJEITADA":
      return "REJEITADO";
    case "CONFLITO":
      return "CONFLITO";
    case "FALHA":
      return "REJEITADO";
    default:
      return invalid("O estado persistido da sincronização é desconhecido.");
  }
}

function record(row: Row, municipalityId: string): SyncOperationRecord {
  const response = responseObject(row);
  const createdAt = row.criado_em;
  if (!(createdAt instanceof Date) || !Number.isFinite(createdAt.getTime()))
    return invalid("A data persistida da sincronização é inválida.");
  const operationUuid = requiredText(row, "operation_uuid");
  const resourceId = row.resource_id;
  const actor = response.userId;
  const payload = response.payload;
  const secretariaIds = response.secretariaIds;
  const unidadeIds = response.unidadeIds;
  return {
    id: requiredText(row, "id"),
    municipalityId,
    prefeitura_id: municipalityId,
    operationUuid,
    operation_uuid: operationUuid,
    tipo: requiredText(row, "resource_type"),
    entidade: requiredText(row, "resource_type"),
    ...(typeof resourceId === "string"
      ? { registroId: resourceId, registro_id: resourceId }
      : {}),
    ...(typeof response.cicloId === "string"
      ? { cicloId: response.cicloId, cycleId: response.cicloId }
      : {}),
    ...(payload && typeof payload === "object" && !Array.isArray(payload)
      ? { payload: payload as Record<string, unknown> }
      : {}),
    status: publicStatus(row.status),
    ...(typeof actor === "string" ? { userId: actor } : {}),
    ...(Array.isArray(secretariaIds) &&
    secretariaIds.every((item) => typeof item === "string")
      ? { secretariaIds: secretariaIds as string[] }
      : {}),
    ...(Array.isArray(unidadeIds) &&
    unidadeIds.every((item) => typeof item === "string")
      ? { unidadeIds: unidadeIds as string[] }
      : {}),
    ...(typeof response.visitId === "string"
      ? { visita_id: response.visitId }
      : {}),
    synchronizedAt:
      row.processado_em instanceof Date
        ? row.processado_em.toISOString()
        : undefined,
  };
}

export class PrismaSyncOperationRepository implements SyncOperationRepository {
  async synchronize(
    operationUuid: string,
    payload: SynchronizeOperationInput,
    municipalityId: string,
  ): Promise<IdempotentResult<SyncOperationRecord>> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const operationId = uuid(operationUuid, "A chave da operação");
    const userId = uuid(String(payload.userId ?? ""), "O usuário da operação");
    const resourceType = payload.entidade ?? payload.tipo;
    if (!resourceType?.trim())
      return invalid("A operação precisa informar seu tipo de recurso.");
    const resourceId = payload.registroId
      ? uuid(payload.registroId, "O registro da operação")
      : null;
    const hash = fingerprint(payload);

    return withPrismaTenant(municipalityId, async (client) => {
      const actors = await prismaFindMany(client, "vinculo_usuario", {
        where: {
          prefeitura_id: prefeituraId,
          usuario_id: userId,
          status: "ATIVO",
        },
        take: 2,
      });
      if (actors.length !== 1)
        throw new PrismaPersistenceError(
          "O usuário não possui vínculo ativo único nesta prefeitura.",
          "PERSISTENCE_TENANT_MISMATCH",
          409,
        );
      const actorId = requiredText(actors[0]!, "id");
      const existing = (
        await prismaFindMany(client, "sync_operacoes", {
          where: {
            prefeitura_id: prefeituraId,
            operation_uuid: operationId,
          },
          take: 2,
        })
      )[0];
      if (existing) {
        const existingRecord = record(existing, municipalityId);
        return {
          outcome:
            existing.payload_hash === hash && existing.actor_id === actorId
              ? "replayed"
              : "conflict",
          record: existingRecord,
        };
      }

      const timestamp = new Date();
      const row = await prismaModel(client, "sync_operacoes").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        operation_uuid: operationId,
        lote_id: null,
        actor_id: actorId,
        device_id: null,
        resource_type: resourceType,
        resource_id: resourceId,
        base_version: null,
        payload_hash: hash,
        status: "SINCRONIZADA",
        recebido_em: timestamp,
        processado_em: timestamp,
        resposta: {
          ...payload,
          ...(typeof payload.cicloId === "string"
            ? { cicloId: payload.cicloId }
            : typeof payload.cycleId === "string"
              ? { cicloId: payload.cycleId }
              : {}),
        },
        criado_em: timestamp,
      });
      return { outcome: "created", record: record(row, municipalityId) };
    });
  }

  async findByOperationUuid(
    operationUuid: string,
    municipalityId: string,
  ): Promise<SyncOperationRecord | null> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const normalizedId = uuid(operationUuid, "A chave da operação");
    return withPrismaTenant(municipalityId, async (client) => {
      const rows = await prismaFindMany(client, "sync_operacoes", {
        where: {
          prefeitura_id: prefeituraId,
          operation_uuid: normalizedId,
        },
        take: 2,
      });
      if (rows.length > 1)
        return invalid("A chave de operação não é única nesta prefeitura.");
      return rows[0] ? record(rows[0], municipalityId) : null;
    });
  }

  async list(municipalityId: string): Promise<readonly SyncOperationRecord[]> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const rows = await prismaFindMany(client, "sync_operacoes", {
        where: { prefeitura_id: prefeituraId },
        orderBy: { criado_em: "desc" },
      });
      return rows.map((row) => record(row, municipalityId));
    });
  }
}
