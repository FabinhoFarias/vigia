import { randomUUID } from "node:crypto";
import type {
  CreateSanitationOccurrenceInput,
  SanitationOccurrenceRecord,
  SanitationStatus,
  SanitationTerritoryRef,
} from "../../modules/gestao/application/sanitation-contracts";
import type { SanitationRepository } from "../../modules/gestao/application/sanitation-repository";
import { PrismaPersistenceError } from "../prisma/prisma-errors";
import { prismaFindMany, prismaModel } from "../prisma/prisma-operations";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
} from "../prisma/prisma-client";

type Row = Record<string, unknown>;
type StoredDetails = {
  version: 1;
  responsavel: string;
  prazo: string;
  observacoes?: string;
  risco?: "BAIXO" | "MEDIO" | "ALTO";
  bairro: string;
  territorioId: string;
};
const invalid = (message: string): never => {
  throw new PrismaPersistenceError(message, "PERSISTENCE_CHECK_CONFLICT", 409);
};
const validStatus = (value: unknown): value is SanitationStatus =>
  value === "ABERTO" || value === "EM_TRATATIVA" || value === "RESOLVIDO";
function details(row: Row): StoredDetails {
  if (typeof row.descricao !== "string")
    return invalid("A ocorrência não possui metadados de saneamento válidos.");
  let value: unknown;
  try {
    value = JSON.parse(row.descricao);
  } catch {
    return invalid("Os metadados persistidos da ocorrência são inválidos.");
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    return invalid("Os metadados persistidos da ocorrência são inválidos.");
  const item = value as Record<string, unknown>;
  if (
    item.version !== 1 ||
    typeof item.responsavel !== "string" ||
    typeof item.prazo !== "string" ||
    typeof item.bairro !== "string" ||
    typeof item.territorioId !== "string"
  )
    return invalid("Os metadados persistidos da ocorrência estão incompletos.");
  if (
    item.risco !== undefined &&
    item.risco !== "BAIXO" &&
    item.risco !== "MEDIO" &&
    item.risco !== "ALTO"
  )
    return invalid("O risco persistido da ocorrência é inválido.");
  return item as StoredDetails;
}
function mapOccurrence(
  row: Row,
  municipalityId: string,
): SanitationOccurrenceRecord {
  const stored = details(row);
  if (
    typeof row.id !== "string" ||
    typeof row.tipo !== "string" ||
    typeof row.local !== "string" ||
    !validStatus(row.status)
  )
    return invalid(
      "A ocorrência persistida possui campos obrigatórios inválidos.",
    );
  const createdAt = row.registrada_em;
  if (!(createdAt instanceof Date) || !Number.isFinite(createdAt.getTime()))
    return invalid("A data da ocorrência persistida é inválida.");
  return {
    id: row.id,
    municipalityId,
    tipo: row.tipo,
    endereco: row.local,
    bairro: stored.bairro,
    responsavel: stored.responsavel,
    prazo: stored.prazo,
    status: row.status,
    ...(stored.observacoes ? { observacoes: stored.observacoes } : {}),
    territorioId: stored.territorioId,
    ...(stored.risco ? { risco: stored.risco } : {}),
    createdAt: createdAt.toISOString(),
    secretariaId: undefined,
    unidadeId:
      typeof row.unidade_responsavel_id === "string"
        ? row.unidade_responsavel_id
        : undefined,
  };
}
function isoDate(value: string): Date {
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  )
    return invalid("O prazo precisa ser uma data ISO válida.");
  return parsed;
}
function encodeDetails(
  input: CreateSanitationOccurrenceInput,
  territory: SanitationTerritoryRef,
): string {
  if (!territory.unidadeId)
    return invalid(
      "A ocorrência exige unidade organizacional persistida para cumprir a chave estrangeira.",
    );
  return JSON.stringify({
    version: 1,
    responsavel: input.responsavel,
    prazo: input.prazo,
    ...(input.observacoes ? { observacoes: input.observacoes } : {}),
    ...(input.risco ? { risco: input.risco } : {}),
    bairro: territory.nome,
    territorioId: territory.id,
  } satisfies StoredDetails);
}

/** Persiste ocorrências no tenant; atributos sem colunas próprias ficam em descrição JSON versionada. */
export class PrismaSanitationRepository implements SanitationRepository {
  async listOccurrences(
    municipalityId: string,
  ): Promise<readonly SanitationOccurrenceRecord[]> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) =>
      (
        await prismaFindMany(client, "ocorrencia", {
          where: { prefeitura_id: prefeituraId },
          orderBy: { registrada_em: "desc" },
        })
      ).map((row) => mapOccurrence(row, municipalityId)),
    );
  }

  async createOccurrence(
    municipalityId: string,
    actorId: string,
    input: CreateSanitationOccurrenceInput,
    territory: SanitationTerritoryRef,
  ): Promise<SanitationOccurrenceRecord> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    if (territory.municipalityId !== municipalityId || !territory.unidadeId)
      return invalid(
        "O território não pertence à prefeitura ativa ou não possui unidade vinculada.",
      );
    const prazo = isoDate(input.prazo);
    const encoded = encodeDetails(input, territory);
    return withPrismaTenant(municipalityId, async (client) => {
      const [actors, units] = await Promise.all([
        prismaFindMany(client, "vinculo_usuario", {
          where: {
            prefeitura_id: prefeituraId,
            usuario_id: actorId,
            status: "ATIVO",
          },
          take: 2,
        }),
        prismaFindMany(client, "unidade_organizacional", {
          where: { prefeitura_id: prefeituraId, id: territory.unidadeId },
          take: 1,
        }),
      ]);
      if (actors.length !== 1)
        return invalid(
          "O autor não possui vínculo ativo único nesta prefeitura.",
        );
      if (!units.length)
        return invalid("A unidade do território não existe nesta prefeitura.");
      const row = await prismaModel(client, "ocorrencia").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        unidade_responsavel_id: territory.unidadeId,
        visita_id: null,
        tipo: input.tipo,
        descricao: encoded,
        sigilo: false,
        local: input.endereco,
        geometria: null,
        autor_id: actors[0]!.id,
        status: "ABERTO",
        registrada_em: new Date(),
      });
      void prazo;
      return mapOccurrence(row, municipalityId);
    });
  }

  async updateStatus(
    municipalityId: string,
    occurrenceId: string,
    status: SanitationStatus,
    actorId: string,
    observation?: string,
  ): Promise<SanitationOccurrenceRecord | null> {
    if (!validStatus(status))
      return invalid("O estado de saneamento não é reconhecido pelo schema.");
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const [row] = await prismaFindMany(client, "ocorrencia", {
        where: { prefeitura_id: prefeituraId, id: occurrenceId },
        take: 1,
      });
      if (!row) return null;
      const actors = await prismaFindMany(client, "vinculo_usuario", {
        where: {
          prefeitura_id: prefeituraId,
          usuario_id: actorId,
          status: "ATIVO",
        },
        take: 2,
      });
      if (actors.length !== 1)
        return invalid(
          "O autor não possui vínculo ativo único nesta prefeitura.",
        );
      const current = mapOccurrence(row, municipalityId);
      const stored = details(row);
      const updatedDetails: StoredDetails = {
        ...stored,
        ...(observation === undefined ? {} : { observacoes: observation }),
      };
      const changed = (await prismaModel(client, "ocorrencia").upsert({
        create: { ...row, descricao: JSON.stringify(updatedDetails), status },
        update: { descricao: JSON.stringify(updatedDetails), status },
        conflictOn: ["prefeitura_id", "id"],
      })) as Row;
      void current;
      return mapOccurrence(changed, municipalityId);
    });
  }
}
