import { randomUUID } from "node:crypto";
import type { AceOperationsRepository } from "../../modules/campo/application/ace-operations-repository";
import type {
  AssignmentRecord,
  CreateReturnInput,
  CreateVisitAttachmentInput,
  CreateVisitInput,
  CreateVisitOccurrenceInput,
  FieldVisitRecord,
  ReturnRecord,
  UpsertAssignmentInput,
  VisitAttachmentRecord,
  VisitOccurrenceRecord,
} from "../../modules/campo/application/contracts";
import type { SyncOperationRepository } from "../../modules/campo/application/sync-operation-repository";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
  type PrismaExecutor,
} from "../prisma/prisma-client";
import { prismaFindMany, prismaModel } from "../prisma/prisma-operations";
import { PrismaPersistenceError } from "../prisma/prisma-errors";

type Row = Record<string, unknown>;
const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function fail(
  message: string,
  code: ConstructorParameters<
    typeof PrismaPersistenceError
  >[1] = "PERSISTENCE_CHECK_CONFLICT",
  status: ConstructorParameters<typeof PrismaPersistenceError>[2] = 409,
): never {
  throw new PrismaPersistenceError(message, code, status);
}

function uuid(value: string, label: string): string {
  if (!uuidPattern.test(value))
    return fail(`${label} precisa ser um UUID válido.`);
  return value;
}

function text(row: Row, key: string, label = key): string {
  const value = row[key];
  if (typeof value !== "string" || !value.trim())
    return fail(`O campo persistido ${label} está ausente ou inválido.`);
  return value;
}

function nullableText(row: Row, key: string): string | undefined {
  const value = row[key];
  if (value === null || value === undefined) return undefined;
  if (typeof value !== "string")
    return fail(`O campo persistido ${key} é inválido.`);
  return value;
}

function date(row: Row, key: string): Date | undefined {
  const value = row[key];
  if (value === null || value === undefined) return undefined;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value;
  return fail(`A data persistida ${key} é inválida.`);
}

function isoDateOnly(value: Date): string {
  return value.toISOString().slice(0, 10);
}

function parsedForm(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "string" || !value) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      const form = (parsed as { form?: unknown }).form;
      if (form && typeof form === "object" && !Array.isArray(form))
        return form as Record<string, unknown>;
    }
  } catch {
    return { observacoes: value };
  }
  return undefined;
}

function publicVisit(
  row: Row,
  municipalityId: string,
  userId: string,
): FieldVisitRecord {
  const launchedAt = date(row, "lancada_em");
  const lastAttempt = date(row, "data_ultima_tentativa");
  const access = row.acesso;
  const contentStatus = row.status_conteudo;
  const status =
    contentStatus === "VALIDADO"
      ? "SINCRONIZADO"
      : contentStatus === "INVALIDADO"
        ? "REJEITADO"
        : "PENDENTE";
  const outcome =
    row.desfecho === "TRABALHADO"
      ? "TRABALHADO"
      : row.desfecho === "RECUSADA"
        ? "RECUSADA"
        : row.desfecho === "FECHADA"
          ? "FECHADA"
          : row.desfecho === "DESOCUPADO"
            ? "DESOCUPADO"
            : undefined;
  return {
    id: text(row, "id"),
    municipalityId,
    prefeitura_id: municipalityId,
    imovelId: text(row, "imovel_id"),
    imovel_id: text(row, "imovel_id"),
    cicloId: text(row, "ciclo_id"),
    ciclo_id: text(row, "ciclo_id"),
    aceId: userId,
    usuarioId: userId,
    autor_id: text(row, "autor_id"),
    ...(typeof row.operation_uuid === "string"
      ? { operationUuid: row.operation_uuid }
      : {}),
    ...(access === "REALIZADO" || access === "RECUSA" || access === "FECHADO"
      ? { acesso: access }
      : {}),
    ...(lastAttempt ? { dataAtividade: isoDateOnly(lastAttempt) } : {}),
    ...(launchedAt ? { visitadoEm: launchedAt.toISOString() } : {}),
    ...(outcome ? { situacao: outcome } : {}),
    ...(launchedAt ? { createdAt: launchedAt.toISOString() } : {}),
    ...(typeof contentStatus === "string"
      ? { statusConteudo: contentStatus }
      : {}),
    status,
    ...(typeof row.origem === "string" ? { origemRegistro: row.origem } : {}),
    ...(parsedForm(row.observacoes)
      ? { formulario: parsedForm(row.observacoes) }
      : {}),
    ...(typeof row.operation_uuid === "string"
      ? {
          operacaoSync: {
            operationUuid: row.operation_uuid,
            status: "SINCRONIZADO",
            recebidaEm: launchedAt?.toISOString() ?? null,
          },
        }
      : {}),
  };
}

async function actorLink(
  client: PrismaExecutor,
  prefeituraId: string,
  userId: string,
): Promise<Row> {
  const links = await prismaFindMany(client, "vinculo_usuario", {
    where: {
      prefeitura_id: prefeituraId,
      usuario_id: uuid(userId, "O usuário"),
      status: "ATIVO",
    },
    take: 2,
  });
  if (links.length !== 1)
    return fail(
      "O usuário não possui vínculo ativo único nesta prefeitura.",
      "PERSISTENCE_TENANT_MISMATCH",
    );
  return links[0]!;
}

function requiredDateInput(value: string | undefined, label: string): Date {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return fail(`${label} precisa usar o formato AAAA-MM-DD.`);
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || isoDateOnly(parsed) !== value)
    return fail(`${label} é inválida.`);
  return parsed;
}

function timeFromInput(
  value: string | undefined,
  activityDate: Date,
): Date | null {
  if (value === undefined) return null;
  if (!/^\d{2}:\d{2}$/.test(value))
    return fail("O horário da visita é inválido.");
  const [hour, minute] = value.split(":").map(Number);
  if (hour! > 23 || minute! > 59)
    return fail("O horário da visita é inválido.");
  const day = isoDateOnly(activityDate);
  return new Date(`${day}T${value}:00-03:00`);
}

function returnReason(value: unknown): ReturnRecord["motivo"] {
  if (
    value === "RECUSA" ||
    value === "FECHADO" ||
    value === "RETORNO" ||
    value === "OUTRO"
  )
    return value;
  return fail("O motivo persistido do retorno é inválido.");
}

function parseReturnDetails(value: string | undefined): {
  motivo?: ReturnRecord["motivo"];
  observacao?: string;
} {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (parsed && typeof parsed === "object") {
      const record = parsed as Record<string, unknown>;
      return {
        ...(record.motivo === "RECUSA" ||
        record.motivo === "FECHADO" ||
        record.motivo === "RETORNO" ||
        record.motivo === "OUTRO"
          ? { motivo: record.motivo }
          : {}),
        ...(typeof record.observacao === "string"
          ? { observacao: record.observacao }
          : {}),
      };
    }
  } catch {
    // Registros antigos armazenavam somente o código do motivo.
  }
  return { motivo: returnReason(value) };
}

function assignmentRecord(
  assignment: Row,
  planning: Row,
  territory: Row,
  actor: Row | undefined,
  municipalityId: string,
): AssignmentRecord {
  const code = text(territory, "codigo_local", "código do quarteirão");
  const number = code.match(/(\d+)$/)?.[1];
  if (!number)
    return fail("O quarteirão persistido não possui código numérico final.");
  return {
    id: text(assignment, "id"),
    municipalityId,
    quarteiraoId: `quarteirao-${number}`,
    aceId: actor ? text(actor, "usuario_id") : null,
    cicloId: text(planning, "ciclo_id"),
    planejamento_id: text(planning, "id"),
    responsavel_id: actor ? text(assignment, "responsavel_id") : null,
    ...(date(assignment, "inicio")
      ? { updatedAt: date(assignment, "inicio")!.toISOString() }
      : {}),
  };
}

/** Adapter ACE com operações relacionais sempre limitadas ao tenant ativo. */
export class PrismaAceOperationsRepository implements AceOperationsRepository {
  constructor(private readonly syncOperations: SyncOperationRepository) {}

  async createVisit(
    payload: CreateVisitInput,
    userId: string,
    municipalityId: string,
    operationUuid: string,
  ) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const propertyId = uuid(payload.imovelId, "O imóvel");
    const cycleId = uuid(payload.cicloId, "O ciclo");
    const operationId = uuid(operationUuid, "A operação");
    return withPrismaTenant(municipalityId, async (client) => {
      const actor = await actorLink(client, prefeituraId, userId);
      const linkId = text(actor, "id");
      const [property, cycle] = await Promise.all([
        prismaFindMany(client, "imovel", {
          where: { prefeitura_id: prefeituraId, id: propertyId },
          take: 1,
        }),
        prismaFindMany(client, "ciclo", {
          where: { prefeitura_id: prefeituraId, id: cycleId },
          take: 1,
        }),
      ]);
      if (!property[0] || !cycle[0])
        return fail(
          "Imóvel ou ciclo não encontrado nesta prefeitura.",
          "PERSISTENCE_FK_CONFLICT",
        );

      const sync = await this.syncOperations.synchronize(
        operationId,
        {
          userId,
          tipo: "VISITA",
          entidade: "visita",
          payload: payload as unknown as Record<string, unknown>,
        },
        municipalityId,
      );
      const priorVisits = await prismaFindMany(client, "visita", {
        where: {
          prefeitura_id: prefeituraId,
          operation_uuid: operationId,
        },
        take: 2,
      });
      if (sync.outcome === "conflict")
        return priorVisits[0]
          ? {
              outcome: "conflict" as const,
              record: await this.visitRecord(
                client,
                priorVisits[0],
                municipalityId,
              ),
            }
          : fail(
              "A chave da operação já está vinculada a outro recurso.",
              "PERSISTENCE_UNIQUE_CONFLICT",
            );
      if (sync.outcome === "replayed") {
        if (priorVisits.length !== 1)
          return fail(
            "A operação de visita existe sem uma visita correspondente.",
            "PERSISTENCE_CHECK_CONFLICT",
          );
        return {
          outcome: "replayed" as const,
          record: await this.visitRecord(
            client,
            priorVisits[0]!,
            municipalityId,
          ),
        };
      }

      const allocations = await prismaFindMany(client, "alocacao_usuario", {
        where: {
          prefeitura_id: prefeituraId,
          vinculo_usuario_id: linkId,
          status: "ATIVO",
          fim: null,
        },
        take: 2,
      });
      if (allocations.length !== 1 || !allocations[0]?.unidade_id)
        return fail(
          "O usuário precisa ter uma alocação ativa e única em unidade para registrar visita.",
          "PERSISTENCE_TENANT_MISMATCH",
        );
      const unitId = text(allocations[0]!, "unidade_id");
      const modalityRows = await prismaFindMany(client, "modalidade_versao", {
        where: { prefeitura_id: prefeituraId, codigo: "LEVANTAMENTO_INDICE" },
        orderBy: { versao: "desc" },
        take: 1,
      });
      const modality = modalityRows[0];
      if (!modality)
        return fail(
          "A modalidade de visita LI não está cadastrada nesta prefeitura.",
          "PERSISTENCE_NOT_FOUND",
          404,
        );

      const activityDate = requiredDateInput(
        payload.dataAtividade,
        "A data da visita",
      );
      const launchedAt = timeFromInput(payload.horaEntrada, activityDate);
      const expeditionRows = await prismaFindMany(client, "expediente", {
        where: {
          prefeitura_id: prefeituraId,
          vinculo_usuario_id: linkId,
          unidade_responsavel_id: unitId,
          data_atividade: activityDate,
          status_expediente: "ABERTA",
        },
        take: 2,
      });
      if (expeditionRows.length > 1)
        return fail(
          "Há mais de um expediente aberto para o usuário nesta data.",
        );
      const expedition =
        expeditionRows[0] ??
        (await prismaModel(client, "expediente").create({
          id: randomUUID(),
          prefeitura_id: prefeituraId,
          unidade_responsavel_id: unitId,
          vinculo_usuario_id: linkId,
          data_atividade: activityDate,
          tipo_expediente: "CAMPO",
          status_expediente: "ABERTA",
          iniciada_em: launchedAt ?? new Date(),
          encerrada_em: null,
          resumo_atividade: null,
        }));

      const planning = await prismaFindMany(client, "planejamento", {
        where: {
          prefeitura_id: prefeituraId,
          ciclo_id: cycleId,
          unidade_responsavel_id: unitId,
          territorio_id: String(property[0]!.quarteirao_id),
        },
        take: 2,
      });
      let planningItemId: string | null = null;
      if (planning.length > 1)
        return fail(
          "O imóvel corresponde a mais de um planejamento territorial.",
        );
      if (planning[0]) {
        const items = await prismaFindMany(client, "item_planejamento", {
          where: {
            prefeitura_id: prefeituraId,
            planejamento_id: text(planning[0]!, "id"),
            imovel_id: propertyId,
          },
          take: 2,
        });
        if (items.length > 1)
          return fail("O imóvel possui itens de planejamento duplicados.");
        planningItemId = items[0] ? text(items[0], "id") : null;
      }

      const visitId = randomUUID();
      const form = JSON.stringify({ version: 1, form: payload });
      const access = payload.acesso ?? "REALIZADO";
      const outcome =
        payload.imovelDesocupado === "S"
          ? "DESOCUPADO"
          : access === "RECUSA"
            ? "RECUSADA"
            : access === "FECHADO"
              ? "FECHADA"
              : "TRABALHADO";
      const saved = await prismaModel(client, "visita").create({
        id: visitId,
        prefeitura_id: prefeituraId,
        imovel_id: propertyId,
        retorno_de_visita_id: null,
        ciclo_id: cycleId,
        expediente_id: text(expedition, "id"),
        item_planejamento_id: planningItemId,
        modalidade_versao_id: text(modality, "id"),
        autor_id: linkId,
        digitador_id: linkId,
        datas_tentativas: [activityDate],
        data_ultima_tentativa: activityDate,
        lancada_em: launchedAt,
        acesso: access,
        origem: payload.origemRegistro ?? "DIGITAL",
        status_conteudo: "VALIDADO",
        posicao: null,
        origem_posicao: null,
        precisao: null,
        observacoes: form,
        motivo_correcao: null,
        desfecho: outcome,
        operation_uuid: operationId,
      });

      return {
        outcome: "created" as const,
        record: await this.visitRecord(client, saved, municipalityId),
      };
    });
  }

  private async visitRecord(
    client: PrismaExecutor,
    row: Row,
    municipalityId: string,
  ): Promise<FieldVisitRecord> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const link = (
      await prismaFindMany(client, "vinculo_usuario", {
        where: {
          prefeitura_id: prefeituraId,
          id: text(row, "autor_id"),
        },
        take: 1,
      })
    )[0];
    if (!link)
      return fail(
        "A autoria da visita não existe nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
      );
    return publicVisit(row, municipalityId, text(link, "usuario_id"));
  }

  async visit(
    id: string,
    municipalityId: string,
  ): Promise<FieldVisitRecord | null> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const visitId = uuid(id, "A visita");
    return withPrismaTenant(municipalityId, async (client) => {
      const rows = await prismaFindMany(client, "visita", {
        where: { prefeitura_id: prefeituraId, id: visitId },
        take: 2,
      });
      if (rows.length > 1)
        return fail("O id da visita não é único nesta prefeitura.");
      return rows[0] ? this.visitRecord(client, rows[0], municipalityId) : null;
    });
  }

  async visits(filters: {
    municipalityId: string;
    aceId?: string;
    propertyId?: string;
  }): Promise<readonly FieldVisitRecord[]> {
    const prefeituraId = resolveDatabasePrefeituraId(filters.municipalityId);
    return withPrismaTenant(filters.municipalityId, async (client) => {
      let actorLinkId: string | undefined;
      if (filters.aceId)
        actorLinkId = text(
          await actorLink(client, prefeituraId, filters.aceId),
          "id",
        );
      const rows = await prismaFindMany(client, "visita", {
        where: {
          prefeitura_id: prefeituraId,
          ...(actorLinkId ? { autor_id: actorLinkId } : {}),
          ...(filters.propertyId
            ? { imovel_id: uuid(filters.propertyId, "O imóvel") }
            : {}),
        },
        orderBy: { lancada_em: "desc" },
      });
      return Promise.all(
        rows.map((row) =>
          this.visitRecord(client, row, filters.municipalityId),
        ),
      );
    });
  }

  async latestVisit(
    propertyId: string,
    municipalityId: string,
  ): Promise<FieldVisitRecord | null> {
    return (await this.visits({ municipalityId, propertyId }))[0] ?? null;
  }

  async createOccurrence(
    visitId: string,
    payload: CreateVisitOccurrenceInput,
    municipalityId: string,
  ): Promise<VisitOccurrenceRecord | null> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const normalizedVisitId = uuid(visitId, "A visita");
    if (payload.categoria || payload.risco)
      return fail(
        "O schema atual não possui colunas para categoria e risco da ocorrência.",
        "PERSISTENCE_CHECK_CONFLICT",
      );
    return withPrismaTenant(municipalityId, async (client) => {
      const visit = (
        await prismaFindMany(client, "visita", {
          where: { prefeitura_id: prefeituraId, id: normalizedVisitId },
          take: 1,
        })
      )[0];
      if (!visit) return null;
      const expedition = (
        await prismaFindMany(client, "expediente", {
          where: {
            prefeitura_id: prefeituraId,
            id: text(visit, "expediente_id"),
          },
          take: 1,
        })
      )[0];
      if (!expedition)
        return fail(
          "O expediente associado à visita não existe.",
          "PERSISTENCE_FK_CONFLICT",
        );
      const createdAt = new Date();
      const row = await prismaModel(client, "ocorrencia").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        unidade_responsavel_id: text(expedition, "unidade_responsavel_id"),
        visita_id: normalizedVisitId,
        tipo: payload.tipo,
        descricao: payload.descricao ?? null,
        sigilo: false,
        local: payload.local ?? null,
        geometria: null,
        autor_id: text(visit, "autor_id"),
        status: "ABERTO",
        registrada_em: createdAt,
      });
      return {
        id: text(row, "id"),
        visitId: normalizedVisitId,
        municipalityId,
        tipo: text(row, "tipo"),
        ...(typeof row.descricao === "string"
          ? { descricao: row.descricao }
          : {}),
        ...(typeof row.local === "string" ? { local: row.local } : {}),
        createdAt: createdAt.toISOString(),
      };
    });
  }

  async occurrences(
    visitId: string | undefined,
    municipalityId: string,
  ): Promise<readonly VisitOccurrenceRecord[]> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const normalizedVisitId = visitId ? uuid(visitId, "A visita") : undefined;
    return withPrismaTenant(municipalityId, async (client) => {
      const rows = await prismaFindMany(client, "ocorrencia", {
        where: {
          prefeitura_id: prefeituraId,
          ...(normalizedVisitId ? { visita_id: normalizedVisitId } : {}),
        },
        orderBy: { registrada_em: "desc" },
      });
      return rows.map((row) => {
        const createdAt = date(row, "registrada_em");
        return {
          id: text(row, "id"),
          visitId: nullableText(row, "visita_id"),
          municipalityId,
          tipo: nullableText(row, "tipo"),
          descricao: nullableText(row, "descricao"),
          local: nullableText(row, "local"),
          ...(createdAt ? { createdAt: createdAt.toISOString() } : {}),
        };
      });
    });
  }

  async createAttachment(
    visitId: string,
    payload: CreateVisitAttachmentInput,
    municipalityId: string,
  ): Promise<VisitAttachmentRecord | null> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const normalizedVisitId = uuid(visitId, "A visita");
    if (!payload.storageKey)
      return fail("O anexo precisa apontar para uma referência externa.");
    return withPrismaTenant(municipalityId, async (client) => {
      const rows = await prismaFindMany(client, "anexo", {
        where: {
          prefeitura_id: prefeituraId,
          visita_id: normalizedVisitId,
          object_key: payload.storageKey,
        },
        take: 2,
      });
      if (!rows.length) return null;
      if (rows.length > 1)
        return fail("A referência do anexo não é única nesta prefeitura.");
      const row = rows[0]!;
      if (
        row.tipo_mime !== payload.tipoMime ||
        (payload.checksum && row.checksum !== payload.checksum)
      )
        return fail(
          "Os metadados não correspondem à referência externa persistida.",
        );
      return {
        id: text(row, "id"),
        municipalityId,
        prefeitura_id: municipalityId,
        visitId: normalizedVisitId,
        visita_id: normalizedVisitId,
        tipoMime: text(row, "tipo_mime"),
        storageKey: text(row, "object_key"),
        object_key: text(row, "object_key"),
        autor_id: text(row, "autor_id"),
        ...(typeof row.checksum === "string"
          ? { checksumSha256: row.checksum }
          : {}),
        status: "REFERENCIA_EXTERNA",
        storage: {
          mode: "REFERENCIA_EXTERNA",
          objectKey: text(row, "object_key"),
          contentStored: false,
        },
      };
    });
  }

  async attachments(
    visitId: string,
    municipalityId: string,
  ): Promise<readonly VisitAttachmentRecord[]> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const normalizedVisitId = uuid(visitId, "A visita");
    return withPrismaTenant(municipalityId, async (client) => {
      const rows = await prismaFindMany(client, "anexo", {
        where: {
          prefeitura_id: prefeituraId,
          visita_id: normalizedVisitId,
        },
      });
      return rows.map((row) => ({
        id: text(row, "id"),
        municipalityId,
        prefeitura_id: municipalityId,
        visitId: normalizedVisitId,
        visita_id: normalizedVisitId,
        ...(typeof row.tipo_mime === "string"
          ? { tipoMime: row.tipo_mime }
          : {}),
        ...(typeof row.object_key === "string"
          ? { storageKey: row.object_key, object_key: row.object_key }
          : {}),
        ...(typeof row.autor_id === "string" ? { autor_id: row.autor_id } : {}),
        ...(typeof row.checksum === "string"
          ? { checksumSha256: row.checksum }
          : {}),
        status: "REFERENCIA_EXTERNA",
        storage: {
          mode: "REFERENCIA_EXTERNA",
          ...(typeof row.object_key === "string"
            ? { objectKey: row.object_key }
            : {}),
          contentStored: false,
        },
      }));
    });
  }

  async createReturn(
    payload: CreateReturnInput,
    userId: string,
    municipalityId: string,
  ): Promise<ReturnRecord> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const propertyId = uuid(payload.imovelId, "O imóvel");
    const cycleId = uuid(payload.cicloId, "O ciclo");
    const actor = uuid(userId, "O usuário");
    return withPrismaTenant(municipalityId, async (client) => {
      const originalVisitId = payload.visitaId
        ? uuid(payload.visitaId, "A visita")
        : undefined;
      const visits = await prismaFindMany(client, "visita", {
        where: {
          prefeitura_id: prefeituraId,
          imovel_id: propertyId,
          ciclo_id: cycleId,
          ...(originalVisitId ? { id: originalVisitId } : {}),
        },
        orderBy: { lancada_em: "desc" },
        take: 1,
      });
      const visit = visits[0];
      if (!visit)
        return fail(
          "Não há visita de origem para registrar o retorno.",
          "PERSISTENCE_FK_CONFLICT",
        );
      const link = await actorLink(client, prefeituraId, actor);
      const deadline = payload.dataPrevista
        ? requiredDateInput(payload.dataPrevista, "A data prevista")
        : null;
      const row = await prismaModel(client, "pendencia_campo").create({
        id: randomUUID(),
        prefeitura_id: prefeituraId,
        visita_origem_id: text(visit, "id"),
        visita_resolucao_id: null,
        motivo: JSON.stringify({
          motivo: payload.motivo,
          observacao: payload.observacao,
        }),
        estado: "ABERTA",
        prazo: deadline,
      });
      return {
        id: text(row, "id"),
        municipalityId,
        imovelId: propertyId,
        cicloId: cycleId,
        aceId: actor,
        motivo: payload.motivo,
        ...(payload.observacao ? { observacao: payload.observacao } : {}),
        ...(payload.dataPrevista ? { dataPrevista: payload.dataPrevista } : {}),
        visitaId: text(visit, "id"),
        visita_id: text(visit, "id"),
        autor_id: text(link, "id"),
      };
    });
  }

  async returns(filters: {
    municipalityId: string;
    aceId?: string;
    propertyId?: string;
    cicloId?: string;
  }): Promise<readonly ReturnRecord[]> {
    const prefeituraId = resolveDatabasePrefeituraId(filters.municipalityId);
    return withPrismaTenant(filters.municipalityId, async (client) => {
      const rows = await prismaFindMany(client, "pendencia_campo", {
        where: { prefeitura_id: prefeituraId },
        orderBy: { prazo: "asc" },
      });
      const results: ReturnRecord[] = [];
      for (const row of rows) {
        const visit = (
          await prismaFindMany(client, "visita", {
            where: {
              prefeitura_id: prefeituraId,
              id: text(row, "visita_origem_id"),
            },
            take: 1,
          })
        )[0];
        if (!visit)
          return fail(
            "A pendência aponta para visita ausente.",
            "PERSISTENCE_FK_CONFLICT",
          );
        const actorLinkId = text(visit, "autor_id");
        const actorLink = (
          await prismaFindMany(client, "vinculo_usuario", {
            where: { prefeitura_id: prefeituraId, id: actorLinkId },
            take: 1,
          })
        )[0];
        if (!actorLink)
          return fail(
            "A autoria da visita de retorno é inválida.",
            "PERSISTENCE_FK_CONFLICT",
          );
        const actorId = text(actorLink, "usuario_id");
        if (
          (filters.aceId && actorId !== filters.aceId) ||
          (filters.propertyId && visit.imovel_id !== filters.propertyId) ||
          (filters.cicloId && visit.ciclo_id !== filters.cicloId)
        )
          continue;
        const details = parseReturnDetails(nullableText(row, "motivo"));
        const deadline = date(row, "prazo");
        results.push({
          id: text(row, "id"),
          municipalityId: filters.municipalityId,
          imovelId: text(visit, "imovel_id"),
          cicloId: text(visit, "ciclo_id"),
          aceId: actorId,
          motivo: details.motivo ?? "OUTRO",
          ...(details.observacao ? { observacao: details.observacao } : {}),
          ...(deadline ? { dataPrevista: isoDateOnly(deadline) } : {}),
          visitaId: text(row, "visita_origem_id"),
          visita_id: text(row, "visita_origem_id"),
          autor_id: actorLinkId,
        });
      }
      return results;
    });
  }

  async upsertAssignment(
    payload: UpsertAssignmentInput,
    municipalityId: string,
  ): Promise<AssignmentRecord> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const cycleId = uuid(payload.cicloId, "O ciclo");
    const number = payload.quarteiraoId.match(/(\d+)$/)?.[1];
    if (!number)
      return fail(
        "O identificador do quarteirão não possui código numérico final.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    return withPrismaTenant(municipalityId, async (client) => {
      const territories = await prismaFindMany(client, "unidade_territorial", {
        where: { prefeitura_id: prefeituraId, tipo: "QUARTEIRAO" },
      });
      const matchingTerritories = territories.filter(
        (row) =>
          typeof row.codigo_local === "string" &&
          row.codigo_local.endsWith(`:${number}`),
      );
      if (matchingTerritories.length !== 1)
        return fail(
          "O quarteirão não corresponde a uma unidade territorial única.",
          "PERSISTENCE_NOT_FOUND",
          404,
        );
      const territory = matchingTerritories[0]!;
      const plans = await prismaFindMany(client, "planejamento", {
        where: {
          prefeitura_id: prefeituraId,
          ciclo_id: cycleId,
          territorio_id: text(territory, "id"),
        },
      });
      if (!plans.length)
        return fail(
          "O quarteirão não possui planejamento neste ciclo.",
          "PERSISTENCE_NOT_FOUND",
          404,
        );
      let actor: Row | undefined;
      if (payload.aceId !== null)
        actor = await actorLink(client, prefeituraId, payload.aceId);
      let result: AssignmentRecord | undefined;
      for (const plan of plans) {
        const planId = text(plan, "id");
        const current = await prismaFindMany(client, "atribuicao", {
          where: { prefeitura_id: prefeituraId, planejamento_id: planId },
        });
        for (const assignment of current)
          await prismaModel(client, "atribuicao")
            .where({ prefeitura_id: prefeituraId, id: text(assignment, "id") })
            .deleteAndCount();
        if (actor) {
          const newAssignment = await prismaModel(client, "atribuicao").create({
            id: randomUUID(),
            prefeitura_id: prefeituraId,
            planejamento_id: planId,
            responsavel_id: text(actor, "id"),
            inicio: new Date(),
            fim: null,
          });
          result = assignmentRecord(
            newAssignment,
            plan,
            territory,
            actor,
            municipalityId,
          );
        } else if (current[0]) {
          result = {
            id: text(current[0], "id"),
            municipalityId,
            quarteiraoId: `quarteirao-${number}`,
            aceId: null,
            cicloId: cycleId,
            planejamento_id: planId,
            responsavel_id: null,
            updatedAt: new Date().toISOString(),
          };
        }
      }
      if (!result)
        return fail(
          "Não há atribuição persistida para remover neste quarteirão.",
          "PERSISTENCE_NOT_FOUND",
          404,
        );
      return result;
    });
  }

  async assignments(
    aceId: string | undefined,
    municipalityId: string,
  ): Promise<readonly AssignmentRecord[]> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const [assignments, plans, territories, actors] = await Promise.all([
        prismaFindMany(client, "atribuicao", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "planejamento", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "unidade_territorial", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "vinculo_usuario", {
          where: { prefeitura_id: prefeituraId },
        }),
      ]);
      const planById = new Map(plans.map((row) => [String(row.id), row]));
      const territoryById = new Map(
        territories.map((row) => [String(row.id), row]),
      );
      const actorById = new Map(actors.map((row) => [String(row.id), row]));
      return assignments.flatMap((assignment) => {
        const plan = planById.get(String(assignment.planejamento_id));
        const territory = plan
          ? territoryById.get(String(plan.territorio_id))
          : undefined;
        const actor = actorById.get(String(assignment.responsavel_id));
        if (!plan || !territory || !actor)
          return fail(
            "A atribuição possui referência ausente nesta prefeitura.",
            "PERSISTENCE_FK_CONFLICT",
          );
        const result = assignmentRecord(
          assignment,
          plan,
          territory,
          actor,
          municipalityId,
        );
        return !aceId || result.aceId === aceId ? [result] : [];
      });
    });
  }
}
