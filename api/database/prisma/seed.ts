import "../../server/load-environment";
import { createHash } from "node:crypto";
import {
  closePrismaClient,
  getPrismaClient,
  withPrismaTenant,
  type PrismaExecutor,
} from "./prisma-client";
import { prismaModel } from "./prisma-operations";
import {
  prismaNumericFromSeed,
  prismaTimestampFromSeed,
} from "./seed-value-normalization";
import { createMockDatabase } from "../mock/create-mock-database";
import modelo from "../schema/modelo-relacional.json";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const unsupportedTypes = new Set([
  "GEOMETRY",
  "GEOMETRY(Point, 4326)",
  "DATERANGE",
  "TSTZRANGE",
  "DATE[]",
]);
const enumValues = new Map(
  Object.entries(modelo.enums).map(([name, values]) => [name, new Set(values)]),
);
const supplementalNumericFields: Record<string, ReadonlySet<string>> = {
  movimentacao_estoque: new Set([
    "quantidade",
    "saldo_anterior",
    "saldo_resultante",
  ]),
};
const supplementalModels = {
  syncBatch: {
    table: "lote_sincronizacao",
    fields: [
      "id",
      "prefeitura_id",
      "actor_id",
      "device_id",
      "status",
      "recebido_em",
      "finalizado_em",
      "resposta",
      "criado_em",
    ],
  },
  syncBatchItem: {
    table: "item_lote_sincronizacao",
    fields: [
      "id",
      "prefeitura_id",
      "lote_id",
      "operation_uuid",
      "sequencia",
      "resultado",
    ],
  },
  cycleAction: {
    table: "acao_ciclo",
    fields: [
      "id",
      "prefeitura_id",
      "ciclo_id",
      "titulo",
      "descricao",
      "tipo",
      "territorio_id",
      "responsavel_id",
      "prazo",
      "prioridade",
      "status",
      "autor_id",
      "criada_em",
      "atualizada_em",
    ],
  },
  stockMovement: {
    table: "movimentacao_estoque",
    fields: [
      "id",
      "prefeitura_id",
      "produto_id",
      "actor_id",
      "tipo",
      "quantidade",
      "saldo_anterior",
      "saldo_resultante",
      "motivo",
      "referencia_id",
      "ocorrido_em",
    ],
  },
  collectionContainer: {
    table: "recipiente_coleta",
    fields: [
      "id",
      "prefeitura_id",
      "imovel_id",
      "visita_id",
      "codigo",
      "tipo",
      "criado_em",
    ],
  },
  laboratorySample: {
    table: "amostra",
    fields: [
      "id",
      "prefeitura_id",
      "operation_uuid",
      "container_id",
      "visita_id",
      "imovel_id",
      "codigo",
      "estado",
      "coletada_em",
      "coletada_por",
      "recebida_em",
      "recebida_por",
      "analise_iniciada_em",
      "analista_id",
      "analisada_em",
      "resultado",
      "observacao",
      "origem_sistema",
    ],
  },
  sampleMovement: {
    table: "movimento_amostra",
    fields: [
      "id",
      "prefeitura_id",
      "amostra_id",
      "actor_id",
      "estado",
      "observacao",
      "ocorrido_em",
    ],
  },
  analysisResult: {
    table: "resultado_analise",
    fields: [
      "id",
      "prefeitura_id",
      "amostra_id",
      "resultado",
      "detalhe",
      "analista_id",
      "analisada_em",
      "observacao",
    ],
  },
  specimenCount: {
    table: "contagem_especime",
    fields: [
      "id",
      "prefeitura_id",
      "resultado_id",
      "especie",
      "fase",
      "quantidade",
    ],
  },
  reportReview: {
    table: "revisao_relatorio",
    fields: [
      "id",
      "prefeitura_id",
      "ciclo_id",
      "generation_id",
      "generated_at",
      "template_version",
      "period_type",
      "reference",
      "ace_id",
      "status",
      "reviewer_id",
      "reviewed_at",
      "reopened_reason",
      "created_at",
      "updated_at",
    ],
  },
  reportReviewEvent: {
    table: "evento_revisao_relatorio",
    fields: [
      "id",
      "prefeitura_id",
      "review_id",
      "actor_id",
      "action",
      "reason_code",
      "note",
      "occurred_at",
    ],
  },
  residentResponsible: {
    table: "morador_responsavel",
    fields: [
      "id",
      "prefeitura_id",
      "imovel_id",
      "nome_ciphertext",
      "cpf_ciphertext",
      "cns_ciphertext",
      "telefone_ciphertext",
      "cpf_blind_index",
      "status_vinculo_aps",
      "fonte",
      "fonte_atualizada_em",
      "criado_em",
      "atualizado_em",
    ],
  },
  privacyAudit: {
    table: "auditoria_privacidade",
    fields: [
      "id",
      "prefeitura_id",
      "actor_id",
      "imovel_id",
      "action",
      "outcome",
      "reason_code",
      "request_id",
      "occurred_at",
      "metadata",
    ],
  },
  serviceClient: {
    table: "service_client",
    fields: [
      "id",
      "prefeitura_id",
      "plataforma_id",
      "client_id",
      "secret_hash",
      "scopes",
      "ativo",
      "criado_em",
      "expiracao",
    ],
  },
  municipalPrivacyPolicy: {
    table: "politica_visibilidade",
    fields: [
      "id",
      "prefeitura_id",
      "unidade_responsavel_id",
      "territorio_id",
      "modo",
      "versao",
      "inicio",
      "fim",
      "responsavel_id",
      "exibir_dados_morador_para_ace",
      "mascarar_cpf_para_ace",
      "horario_inicio",
      "horario_fim",
      "dias_permitidos",
      "vigencia_ativa",
      "excecoes_ace_ids",
    ],
  },
  integrationOutbox: {
    table: "outbox_integracao",
    fields: [
      "id",
      "prefeitura_id",
      "event_type",
      "aggregate_type",
      "aggregate_id",
      "payload",
      "occurred_at",
      "available_at",
      "published_at",
      "attempts",
      "last_error",
    ],
  },
} as const;

async function normalizeSupplementalRow(
  table: string,
  fields: readonly string[],
  source: Record<string, unknown>,
) {
  const aliases: Record<string, string> = {
    nome_ciphertext: "nome_completo_cifrado",
    cpf_ciphertext: "cpf_cifrado",
    cns_ciphertext: "cns_cifrado",
    telefone_ciphertext: "telefone_cifrado",
    imovel_id: "imovelId",
    exibir_dados_morador_para_ace: "exibirDadosMoradorParaAce",
    mascarar_cpf_para_ace: "mascararCpfParaAce",
    horario_inicio: "horarioInicio",
    horario_fim: "horarioFim",
    dias_permitidos: "diasPermitidos",
    vigencia_ativa: "vigenciaAtiva",
    excecoes_ace_ids: "excecoesAceIds",
    container_id: "recipiente_id",
    coletada_por: "coletor_id",
    actor_id: "responsavel_id",
    analista_id: "responsavel_id",
    analisada_em: "registrado_em",
  };
  const dateFields = new Set([
    "criado_em",
    "atualizado_em",
    "ocorrido_em",
    "coletada_em",
    "recebida_em",
    "recebido_em",
    "processado_em",
    "analise_iniciada_em",
    "analisada_em",
    "expiracao",
    "finalizado_em",
    "prazo",
    "generated_at",
    "reviewed_at",
    "created_at",
    "updated_at",
    "occurred_at",
    "fonte_atualizada_em",
    "available_at",
    "published_at",
  ]);
  const row: Record<string, unknown> = {};
  for (const field of fields) {
    const sourceField = aliases[field] ?? field;
    let raw = source[field] ?? source[sourceField];
    if (field === "actor_id")
      raw = source.actor_id ?? source.autor_id ?? source.responsavel_id;
    if (field === "referencia_id")
      raw = source.referencia_id ?? source.origem_id;
    if (table === "laboratorySample" && field === "codigo")
      raw = source.numero_amostra ?? source.id;
    if (table === "analysisResult" && field === "resultado") {
      const result = raw as Record<string, unknown> | string | null | undefined;
      raw =
        typeof result === "object" && result !== null
          ? result.classificacao
          : result;
    }
    if (table === "analysisResult" && field === "detalhe")
      raw = source.resultado;
    if (raw === undefined) continue;
    if (raw === null) {
      row[field] = null;
    } else if (
      field === "id" ||
      field.endsWith("_id") ||
      field.endsWith("_uuid")
    ) {
      row[field] = deterministicUuid(String(raw));
    } else if (dateFields.has(field)) {
      row[field] = prismaTimestampFromSeed(raw, `${table}.${field}`);
    } else if (supplementalNumericFields[table]?.has(field)) {
      row[field] = await prismaNumericFromSeed(raw, `${table}.${field}`);
    } else {
      row[field] = raw;
    }
  }
  return row;
}

function deterministicUuid(value: string): string {
  if (uuidPattern.test(value)) return value;
  const bytes = createHash("sha256")
    .update(`vigia-demo:${value}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function normalizeRow(
  entity: (typeof modelo.entities)[number],
  source: Record<string, unknown>,
) {
  const result: Record<string, unknown> = {};
  for (const attribute of entity.attributes) {
    if (unsupportedTypes.has(attribute.sourceType)) continue;
    const raw = source[attribute.name];
    if (raw === undefined) continue;
    if (raw === null) {
      result[attribute.name] = null;
      continue;
    }
    if (attribute.sourceType === "UUID") {
      result[attribute.name] = deterministicUuid(String(raw));
      continue;
    }
    if (enumValues.has(attribute.sourceType)) {
      if (enumValues.get(attribute.sourceType)!.has(String(raw)))
        result[attribute.name] = raw;
      continue;
    }
    if (attribute.sourceType === "NUMERIC") {
      result[attribute.name] = await prismaNumericFromSeed(
        raw,
        `${entity.name}.${attribute.name}`,
      );
      continue;
    }
    if (["DATE", "TIMESTAMPTZ"].includes(attribute.sourceType)) {
      result[attribute.name] = prismaTimestampFromSeed(
        raw,
        `${entity.name}.${attribute.name}`,
      );
      continue;
    }
    result[attribute.name] = raw;
  }
  if (entity.name === "visita" && typeof source.operation_uuid === "string")
    result.operation_uuid = deterministicUuid(source.operation_uuid);
  return result;
}

function topologicalEntities() {
  const names = modelo.entities.map((entity) => entity.name);
  const dependencies = new Map(names.map((name) => [name, new Set<string>()]));
  for (const entity of modelo.entities) {
    if (
      entity.name !== "prefeitura" &&
      entity.attributes.some((attribute) => attribute.name === "prefeitura_id")
    ) {
      dependencies.get(entity.name)?.add("prefeitura");
    }
  }
  for (const relation of modelo.relationships) {
    if (
      relation.foreignKeyOwner &&
      relation.foreignKeyTarget &&
      relation.foreignKeyOwner !== relation.foreignKeyTarget
    ) {
      dependencies
        .get(relation.foreignKeyOwner)
        ?.add(relation.foreignKeyTarget);
    }
  }
  const ordered: string[] = [];
  const remaining = new Set(names);
  while (remaining.size) {
    const ready = [...remaining].filter((name) =>
      [...dependencies.get(name)!].every(
        (dependency) => !remaining.has(dependency),
      ),
    );
    if (!ready.length) {
      ordered.push(...remaining);
      break;
    }
    ready.forEach((name) => {
      remaining.delete(name);
      ordered.push(name);
    });
  }
  return ordered;
}

async function seed() {
  const prisma = await getPrismaClient();
  const database = createMockDatabase();
  const relationalRows = database.relational.exportSeed();
  const municipalityIds = [
    ...new Set(database.properties.map((property) => property.municipalityId)),
  ];
  if (municipalityIds.length < 2)
    throw new Error(
      "O seed de integração exige pelo menos duas prefeituras para validar isolamento multi-tenant.",
    );
  const tenantMap = Object.fromEntries(
    municipalityIds.map((municipalityId) => [
      municipalityId,
      deterministicUuid(municipalityId),
    ]),
  );
  const configuredTenantMap = JSON.parse(
    process.env.API_DATABASE_TENANT_IDS_JSON ?? "{}",
  ) as Record<string, string>;
  for (const [municipalityId, prefeituraId] of Object.entries(tenantMap)) {
    if (
      configuredTenantMap[municipalityId] &&
      configuredTenantMap[municipalityId] !== prefeituraId
    )
      throw new Error(
        `O seed demonstrativo requer ${municipalityId}=${prefeituraId} em API_DATABASE_TENANT_IDS_JSON.`,
      );
  }
  process.env.API_DATABASE_TENANT_IDS_JSON = JSON.stringify({
    ...configuredTenantMap,
    ...tenantMap,
  });
  for (const entityName of topologicalEntities()) {
    const entity = modelo.entities.find(
      (candidate) => candidate.name === entityName,
    )!;
    const primaryFields = entity.attributes
      .filter((attribute) => attribute.primaryKey)
      .map((attribute) => attribute.name);
    const rows =
      relationalRows[entityName as keyof typeof relationalRows] ?? [];
    const persistRow = async (
      client: PrismaExecutor,
      source: Record<string, unknown>,
    ) => {
      const row = await normalizeRow(entity, source);
      await prismaModel(client, entityName).upsert({
        create: row,
        update: row,
        conflictOn: primaryFields,
      });
    };
    if (entityName === "visita") {
      const visits = relationalRows.visita ?? [];
      const operationRows = visits.map((visit) => {
        const operationUuid = String(visit.operation_uuid ?? "");
        if (!operationUuid || !visit.autor_id)
          throw new Error(
            `A visita ${String(visit.id)} não contém operation_uuid/autor_id para o seed de sincronização.`,
          );
        return {
          id: `sync-operation:${operationUuid}`,
          prefeitura_id: visit.prefeitura_id,
          operation_uuid: operationUuid,
          actor_id: visit.autor_id,
          resource_type: "visita",
          resource_id: visit.id,
          status:
            visit.estado_envio === "SINCRONIZADO" ? "SINCRONIZADA" : "PENDENTE",
          recebido_em:
            visit.lancada_em ?? visit.createdAt ?? visit.data_visita ?? null,
          processado_em:
            visit.lancada_em ?? visit.createdAt ?? visit.data_visita ?? null,
        };
      });
      const rowsByMunicipality = new Map<string, typeof operationRows>();
      for (const row of operationRows) {
        const municipalityId = String(row.prefeitura_id ?? "");
        const group = rowsByMunicipality.get(municipalityId) ?? [];
        group.push(row);
        rowsByMunicipality.set(municipalityId, group);
      }
      for (const [municipalityId, tenantRows] of rowsByMunicipality) {
        await withPrismaTenant(municipalityId, async (client) => {
          for (const source of tenantRows) {
            const row = await normalizeSupplementalRow(
              "sync_operacoes",
              [
                "id",
                "prefeitura_id",
                "operation_uuid",
                "actor_id",
                "resource_type",
                "resource_id",
                "status",
                "recebido_em",
                "processado_em",
              ],
              source,
            );
            await prismaModel(client, "sync_operacoes").upsert({
              create: row,
              update: row,
              conflictOn: ["id"],
            });
          }
        });
      }
    }
    if (
      entity.attributes.some((attribute) => attribute.name === "prefeitura_id")
    ) {
      const rowsByMunicipality = new Map<string, Record<string, unknown>[]>();
      for (const source of rows) {
        const municipalityId = String(source.prefeitura_id ?? "");
        const group = rowsByMunicipality.get(municipalityId) ?? [];
        group.push(source);
        rowsByMunicipality.set(municipalityId, group);
      }
      for (const [municipalityId, tenantRows] of rowsByMunicipality) {
        for (let offset = 0; offset < tenantRows.length; offset += 100) {
          const chunk = tenantRows.slice(offset, offset + 100);
          await withPrismaTenant(municipalityId, async (client) => {
            for (const source of chunk) await persistRow(client, source);
          });
        }
      }
    } else {
      for (const source of rows) await persistRow(prisma, source);
    }
  }

  for (const definition of Object.values(supplementalModels)) {
    let rows =
      relationalRows[definition.table as keyof typeof relationalRows] ?? [];
    if (definition.table === "politica_visibilidade") {
      rows = (relationalRows.prefeitura ?? []).map((municipality) => {
        const municipalityId = String(municipality.prefeitura_id ?? "");
        const manager = database.api.usuarios.find(
          (user) =>
            user.municipalityId === municipalityId &&
            (user.role === "GESTOR" || user.role === "ADMIN") &&
            user.unidadeIds.length > 0,
        );
        if (!manager)
          throw new Error(
            `Não há gestor/admin com unidade definida para semear a política municipal de ${municipalityId}.`,
          );
        return {
          id: `politica-visibilidade:${municipalityId}:ace`,
          prefeitura_id: municipalityId,
          unidade_responsavel_id: manager.unidadeIds[0],
          territorio_id: null,
          responsavel_id: `vinculo:${manager.id}`,
          exibirDadosMoradorParaAce: municipality.exibirDadosMoradorParaAce,
          mascararCpfParaAce: municipality.mascararCpfParaAce,
          horarioInicio: municipality.horarioInicio,
          horarioFim: municipality.horarioFim,
          diasPermitidos: municipality.diasPermitidos,
          vigenciaAtiva: municipality.vigenciaAtiva,
          excecoesAceIds: municipality.excecoesAceIds,
        };
      });
    }
    if (definition.table === "recipiente_coleta") {
      const samples = relationalRows.amostra ?? [];
      rows = rows.map((container) => {
        const sample = samples.find(
          (candidate) => candidate.recipiente_id === container.id,
        );
        return {
          ...container,
          imovel_id: sample?.imovelId,
          visita_id: sample?.visita_id,
        };
      });
    }
    const rowsByMunicipality = new Map<string, Record<string, unknown>[]>();
    for (const source of rows) {
      const municipalityId = String(source.prefeitura_id ?? "");
      if (!municipalityId)
        throw new Error(
          `A entidade ${definition.table} contém registro sem prefeitura_id.`,
        );
      const group = rowsByMunicipality.get(municipalityId) ?? [];
      group.push(source);
      rowsByMunicipality.set(municipalityId, group);
    }
    for (const [municipalityId, tenantRows] of rowsByMunicipality) {
      await withPrismaTenant(municipalityId, async (client) => {
        for (const source of tenantRows) {
          const row = await normalizeSupplementalRow(
            definition.table,
            definition.fields,
            source,
          );
          if (!row.id)
            throw new Error(
              `A entidade ${definition.table} contém registro sem id.`,
            );
          await prismaModel(client, definition.table).upsert({
            create: row,
            update: row,
            conflictOn: ["id"],
          });
        }
      });
    }
  }

  console.info(
    `Seed de demonstração idempotente concluído (${municipalityIds.length} prefeituras).`,
  );
  console.info(
    `Mapa local API_DATABASE_TENANT_IDS_JSON=${JSON.stringify(tenantMap)}`,
  );
}

seed()
  .catch((error: unknown) => {
    console.error("Falha no seed Prisma:", error);
    process.exitCode = 1;
  })
  .finally(closePrismaClient);
