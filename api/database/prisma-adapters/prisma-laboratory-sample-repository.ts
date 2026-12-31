import { randomUUID } from "node:crypto";
import type { IdempotentResult } from "../../core/application/ports/idempotency";
import type { LaboratorySample } from "../../modules/laboratorio/domain/sample";
import type { SampleState } from "../../modules/laboratorio/domain/sample";
import type { LaboratorySampleRepository } from "../../modules/laboratorio/application/sample-repository";
import type {
  CompleteSampleAnalysisInput,
  CreateExternalSampleInput,
  LaboratoryMutationRecord,
  LaboratorySampleRecord,
  ReceiveSampleInput,
} from "../../modules/laboratorio/application/laboratory-contracts";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
  type PrismaExecutor,
} from "../prisma/prisma-client";
import { prismaFindMany, prismaModel } from "../prisma/prisma-operations";
import { PrismaPersistenceError } from "../prisma/prisma-errors";

type Row = Record<string, unknown>;
const states = new Set([
  "COLETADA",
  "RECEBIDA",
  "EM_ANALISE",
  "RESULTADO",
  "ANALISADA",
  "INCONCLUSIVA",
  "CONCLUIDA",
  "PENDENTE",
]);
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function invalid(message: string): never {
  throw new PrismaPersistenceError(message, "PERSISTENCE_CHECK_CONFLICT", 409);
}
function requiredText(row: Row, field: string): string {
  const value = row[field];
  if (typeof value !== "string" || !value.trim())
    return invalid(`O campo persistido ${field} está ausente ou inválido.`);
  return value;
}
function nullableText(row: Row, field: string): string | undefined {
  const value = row[field];
  if (value === null || value === undefined) return undefined;
  if (typeof value !== "string")
    return invalid(`O campo persistido ${field} é inválido.`);
  return value;
}
function requiredDate(row: Row, field: string): Date {
  const value = row[field];
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  return invalid(`A data persistida ${field} está ausente ou inválida.`);
}
function nullableIso(row: Row, field: string): string | null {
  const value = row[field];
  if (value === null || value === undefined) return null;
  if (!(value instanceof Date) || !Number.isFinite(value.getTime()))
    return invalid(`A data persistida ${field} é inválida.`);
  return value.toISOString();
}
function operationId(value: string): string {
  if (!uuidPattern.test(value))
    return invalid("A operação da amostra precisa usar um UUID válido.");
  return value;
}
function rowState(row: Row): LaboratorySampleRecord["status"] {
  const state = requiredText(row, "estado");
  if (!states.has(state))
    return invalid("O estado persistido da amostra é inválido.");
  return state as LaboratorySampleRecord["status"];
}
function resultValue(value: unknown): LaboratorySampleRecord["resultado"] {
  if (value === null || typeof value === "string") return value;
  if (typeof value === "object" && !Array.isArray(value))
    return value as Record<string, unknown>;
  return invalid("O resultado persistido da amostra é inválido.");
}
function record(row: Row, municipalityId: string): LaboratorySampleRecord {
  const result = resultValue(row.resultado);
  const receivedAt = nullableIso(row, "recebida_em");
  const analyzedAt = nullableIso(row, "analisada_em");
  const collectedAt = nullableIso(row, "coletada_em");
  if (!collectedAt)
    return invalid("A amostra não possui data de coleta persistida.");
  const observation = nullableText(row, "observacao");
  return {
    id: requiredText(row, "id"),
    municipalityId,
    prefeitura_id: municipalityId,
    codigo: requiredText(row, "codigo"),
    status: rowState(row),
    estado: requiredText(row, "estado"),
    resultado: result,
    imovelId: nullableText(row, "imovel_id") ?? "",
    imovel_id: nullableText(row, "imovel_id") ?? null,
    ...(nullableText(row, "visita_id")
      ? {
          visitId: nullableText(row, "visita_id")!,
          visita_id: nullableText(row, "visita_id")!,
        }
      : { visita_id: null }),
    coletada_em: collectedAt,
    coletadaEm: collectedAt,
    collectedAt,
    recebida_em: receivedAt,
    recebidaEm: receivedAt,
    receivedAt,
    recebida_por: nullableText(row, "recebida_por") ?? null,
    recebidaPor: nullableText(row, "recebida_por") ?? null,
    analise_iniciada_em: nullableIso(row, "analise_iniciada_em"),
    analysisStartedAt: nullableIso(row, "analise_iniciada_em"),
    analista_id: nullableText(row, "analista_id"),
    analistaId: nullableText(row, "analista_id") ?? null,
    ...(analyzedAt
      ? { analisada_em: analyzedAt, analisadaEm: analyzedAt }
      : {}),
    observacao: observation,
    observacaoResultado: observation,
    origemSistema: nullableText(row, "origem_sistema"),
  };
}

async function activeActorLink(
  client: PrismaExecutor,
  prefeituraId: string,
  actorId: string,
): Promise<string> {
  const links = await prismaFindMany(client, "vinculo_usuario", {
    where: {
      prefeitura_id: prefeituraId,
      usuario_id: actorId,
      status: "ATIVO",
    },
    take: 2,
  });
  if (links.length !== 1)
    throw new PrismaPersistenceError(
      "O ator não possui vínculo ativo único nesta prefeitura.",
      "PERSISTENCE_TENANT_MISMATCH",
      409,
    );
  return requiredText(links[0]!, "id");
}

async function platformId(
  client: PrismaExecutor,
  prefeituraId: string,
): Promise<string> {
  const row = (
    await prismaFindMany(client, "prefeitura", {
      where: { id: prefeituraId },
      take: 1,
    })
  )[0];
  if (!row)
    throw new PrismaPersistenceError(
      "A prefeitura não foi encontrada.",
      "PERSISTENCE_NOT_FOUND",
      404,
    );
  return requiredText(row, "plataforma_id");
}

async function domainSample(
  client: PrismaExecutor,
  row: Row,
  municipalityId: string,
): Promise<LaboratorySample> {
  const state = rowState(row);
  if (
    state !== "COLETADA" &&
    state !== "RECEBIDA" &&
    state !== "EM_ANALISE" &&
    state !== "RESULTADO"
  ) {
    return invalid(
      "O estado da amostra não pode ser convertido para o agregado de laboratório.",
    );
  }
  const collectedAt = requiredDate(row, "coletada_em").toISOString();
  const source = nullableText(row, "origem_sistema");
  return {
    id: requiredText(row, "id"),
    municipalityId,
    platformId: await platformId(
      client,
      resolveDatabasePrefeituraId(municipalityId),
    ),
    ...(nullableText(row, "visita_id")
      ? { visitId: nullableText(row, "visita_id")! }
      : {}),
    ...(source ? { externalSource: source } : {}),
    collectedAt,
    state,
  };
}

export class PrismaLaboratorySampleRepository
  implements LaboratorySampleRepository
{
  async list(
    municipalityId: string,
  ): Promise<readonly LaboratorySampleRecord[]> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const rows = await prismaFindMany(client, "amostra", {
        where: { prefeitura_id: prefeituraId },
        orderBy: { coletada_em: "desc" },
      });
      return rows.map((row) => record(row, municipalityId));
    });
  }

  async save(
    sample: LaboratorySample,
    operationUuid: string,
    actorLinkId: string,
  ): Promise<void> {
    const prefeituraId = resolveDatabasePrefeituraId(sample.municipalityId);
    const opId = operationId(operationUuid);
    await withPrismaTenant(sample.municipalityId, async (client) => {
      const existing = (
        await prismaFindMany(client, "amostra", {
          where: { prefeitura_id: prefeituraId, operation_uuid: opId },
          take: 1,
        })
      )[0];
      if (existing) {
        if (
          String(existing.id) !== sample.id ||
          String(existing.codigo) !== sample.id ||
          String(existing.coletada_em) !== sample.collectedAt ||
          (existing.visita_id ?? undefined) !== sample.visitId ||
          String(existing.coletada_por) !== actorLinkId
        ) {
          throw new PrismaPersistenceError(
            "A operação de coleta já foi usada por outra amostra.",
            "PERSISTENCE_UNIQUE_CONFLICT",
            409,
          );
        }
        return;
      }
      await prismaModel(client, "amostra").create({
        id: sample.id,
        prefeitura_id: prefeituraId,
        operation_uuid: opId,
        visita_id: sample.visitId ?? null,
        imovel_id: null,
        codigo: sample.id,
        estado: sample.state,
        coletada_em: new Date(sample.collectedAt),
        coletada_por: actorLinkId,
        recebida_em: null,
        recebida_por: null,
        analise_iniciada_em: null,
        analista_id: null,
        analisada_em: null,
        resultado: null,
        observacao: null,
        origem_sistema: sample.externalSource ?? null,
      });
    });
  }

  async get(
    municipalityId: string,
    sampleId: string,
  ): Promise<LaboratorySample | null> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const row = (
        await prismaFindMany(client, "amostra", {
          where: { prefeitura_id: prefeituraId, id: sampleId },
          take: 1,
        })
      )[0];
      return row ? domainSample(client, row, municipalityId) : null;
    });
  }

  async changeState(
    municipalityId: string,
    sampleId: string,
    state: SampleState,
    actorId: string,
  ): Promise<LaboratorySample | null> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const row = (
        await prismaFindMany(client, "amostra", {
          where: { prefeitura_id: prefeituraId, id: sampleId },
          take: 1,
        })
      )[0];
      if (!row) return null;
      const actorLinkId = await activeActorLink(client, prefeituraId, actorId);
      const now = new Date();
      await prismaModel(client, "amostra").upsert({
        create: { ...row, estado: state },
        update: { estado: state },
        conflictOn: ["prefeitura_id", "id"],
      });
      await prismaModel(client, "movimento_amostra").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        amostra_id: sampleId,
        actor_id: actorLinkId,
        estado: state,
        observacao: `Estado atualizado para ${state}.`,
        ocorrido_em: now,
      });
      const updated = { ...row, estado: state };
      return domainSample(client, updated, municipalityId);
    });
  }

  async createExternalSample(
    municipalityId: string,
    actorId: string,
    clientId: string | undefined,
    operationUuid: string,
    values: CreateExternalSampleInput,
  ): Promise<IdempotentResult<LaboratorySampleRecord>> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const opId = operationId(operationUuid);
    return withPrismaTenant(municipalityId, async (client) => {
      const existing = (
        await prismaFindMany(client, "amostra", {
          where: { prefeitura_id: prefeituraId, operation_uuid: opId },
          take: 1,
        })
      )[0];
      if (existing) {
        const same =
          existing.codigo === values.codigo &&
          (existing.visita_id ?? undefined) === values.visitaId &&
          (existing.imovel_id ?? undefined) === values.imovelId;
        if (!same)
          throw new PrismaPersistenceError(
            "A chave de operação já foi usada por outra coleta.",
            "PERSISTENCE_UNIQUE_CONFLICT",
            409,
          );
        return {
          outcome: "replayed",
          record: record(existing, municipalityId),
        };
      }
      const actorLinkId = await activeActorLink(client, prefeituraId, actorId);
      if (values.visitaId) {
        const visit = (
          await prismaFindMany(client, "visita", {
            where: { prefeitura_id: prefeituraId, id: values.visitaId },
            take: 1,
          })
        )[0];
        if (!visit)
          throw new PrismaPersistenceError(
            "A visita informada não existe nesta prefeitura.",
            "PERSISTENCE_FK_CONFLICT",
            409,
          );
      }
      if (values.imovelId) {
        const property = (
          await prismaFindMany(client, "imovel", {
            where: { prefeitura_id: prefeituraId, id: values.imovelId },
            take: 1,
          })
        )[0];
        if (!property)
          throw new PrismaPersistenceError(
            "O imóvel informado não existe nesta prefeitura.",
            "PERSISTENCE_FK_CONFLICT",
            409,
          );
      }
      const collectedAt = values.coletadaEm
        ? new Date(values.coletadaEm)
        : new Date();
      if (!Number.isFinite(collectedAt.getTime()))
        invalid("A data da coleta é inválida.");
      const id = randomUUID();
      const source =
        values.origemSistema ?? (clientId ? `CLIENT:${clientId}` : null);
      const created = await prismaModel(client, "amostra").create({
        id,
        prefeitura_id: prefeituraId,
        operation_uuid: opId,
        visita_id: values.visitaId ?? null,
        imovel_id: values.imovelId ?? null,
        codigo: values.codigo,
        estado: "COLETADA",
        coletada_em: collectedAt,
        coletada_por: actorLinkId,
        recebida_em: null,
        recebida_por: null,
        analise_iniciada_em: null,
        analista_id: null,
        analisada_em: null,
        resultado: null,
        observacao: values.observacao ?? null,
        origem_sistema: source,
      });
      await prismaModel(client, "movimento_amostra").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        amostra_id: id,
        actor_id: actorLinkId,
        estado: "COLETADA",
        observacao: values.observacao ?? null,
        ocorrido_em: collectedAt,
      });
      return { outcome: "created", record: record(created, municipalityId) };
    });
  }

  async receiveSample(
    municipalityId: string,
    sampleId: string,
    actorId: string,
    values: ReceiveSampleInput,
  ): Promise<LaboratoryMutationRecord | null> {
    return this.mutate(
      municipalityId,
      sampleId,
      actorId,
      "RECEBIDA",
      values.recebidaEm,
      values.observacao,
    );
  }
  async startAnalysis(
    municipalityId: string,
    sampleId: string,
    actorId: string,
  ): Promise<LaboratoryMutationRecord | null> {
    return this.mutate(municipalityId, sampleId, actorId, "EM_ANALISE");
  }
  async completeAnalysis(
    municipalityId: string,
    sampleId: string,
    actorId: string,
    values: CompleteSampleAnalysisInput,
  ): Promise<LaboratoryMutationRecord | null> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const row = (
        await prismaFindMany(client, "amostra", {
          where: { prefeitura_id: prefeituraId, id: sampleId },
          take: 1,
        })
      )[0];
      if (!row) return null;
      if (row.estado !== "EM_ANALISE")
        throw new PrismaPersistenceError(
          "A amostra precisa estar em análise para registrar o resultado.",
          "PERSISTENCE_CHECK_CONFLICT",
          409,
        );
      const actorLinkId = await activeActorLink(client, prefeituraId, actorId);
      const analyzedAt = new Date();
      const detail = {
        resultado: values.resultado,
        ...(values.observacao ? { observacao: values.observacao } : {}),
      };
      const updated = await prismaModel(client, "amostra").upsert({
        create: {
          ...row,
          estado: "RESULTADO",
          analista_id: actorLinkId,
          analisada_em: analyzedAt,
          resultado: detail,
          observacao: values.observacao ?? row.observacao ?? null,
        },
        update: {
          estado: "RESULTADO",
          analista_id: actorLinkId,
          analisada_em: analyzedAt,
          resultado: detail,
          observacao: values.observacao ?? row.observacao ?? null,
        },
        conflictOn: ["prefeitura_id", "id"],
      });
      await prismaModel(client, "resultado_analise").upsert({
        create: {
          id: randomUUID(),
          prefeitura_id: prefeituraId,
          amostra_id: sampleId,
          resultado: values.resultado,
          detalhe: detail,
          analista_id: actorLinkId,
          analisada_em: analyzedAt,
          observacao: values.observacao ?? null,
        },
        update: {
          resultado: values.resultado,
          detalhe: detail,
          analista_id: actorLinkId,
          analisada_em: analyzedAt,
          observacao: values.observacao ?? null,
        },
        conflictOn: ["prefeitura_id", "amostra_id"],
      });
      await prismaModel(client, "movimento_amostra").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        amostra_id: sampleId,
        actor_id: actorLinkId,
        estado: "RESULTADO",
        observacao: values.observacao ?? values.resultado,
        ocorrido_em: analyzedAt,
      });
      return record(updated as Row, municipalityId);
    });
  }

  private async mutate(
    municipalityId: string,
    sampleId: string,
    actorId: string,
    next: "RECEBIDA" | "EM_ANALISE",
    date?: string,
    observation?: string,
  ): Promise<LaboratoryMutationRecord | null> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const row = (
        await prismaFindMany(client, "amostra", {
          where: { prefeitura_id: prefeituraId, id: sampleId },
          take: 1,
        })
      )[0];
      if (!row) return null;
      const expected = next === "RECEBIDA" ? "COLETADA" : "RECEBIDA";
      if (row.estado !== expected)
        throw new PrismaPersistenceError(
          `A amostra precisa estar em ${expected} para avançar.`,
          "PERSISTENCE_CHECK_CONFLICT",
          409,
        );
      const actorLinkId = await activeActorLink(client, prefeituraId, actorId);
      const occurredAt = date ? new Date(date) : new Date();
      if (!Number.isFinite(occurredAt.getTime()))
        invalid("A data informada para a operação é inválida.");
      const fields =
        next === "RECEBIDA"
          ? {
              estado: next,
              recebida_em: occurredAt,
              recebida_por: actorLinkId,
              observacao: observation ?? row.observacao ?? null,
            }
          : {
              estado: next,
              analise_iniciada_em: occurredAt,
              analista_id: actorLinkId,
              observacao: observation ?? row.observacao ?? null,
            };
      const updated = await prismaModel(client, "amostra").upsert({
        create: { ...row, ...fields },
        update: fields,
        conflictOn: ["prefeitura_id", "id"],
      });
      await prismaModel(client, "movimento_amostra").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        amostra_id: sampleId,
        actor_id: actorLinkId,
        estado: next,
        observacao: observation ?? null,
        ocorrido_em: occurredAt,
      });
      return record(updated as Row, municipalityId);
    });
  }
}
