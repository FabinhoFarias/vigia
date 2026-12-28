#!/usr/bin/env -S node
import type { Contract as End } from "../../snapshots/6013e554762a0aed5ff8eef58f30fbfde64c02df794db476d597b15f5fe1b39c/contract";
import endContract from "../../snapshots/6013e554762a0aed5ff8eef58f30fbfde64c02df794db476d597b15f5fe1b39c/contract.json" with { type: "json" };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  rawSql,
  sql,
} from "@prisma/orm-postgres/migration";

const tenantTables = [
  "secretaria",
  "unidade_organizacional",
  "alocacao_usuario",
  "prefeitura_modulo",
  "unidade_modulo",
  "versao_configuracao_municipal",
  "compartilhamento_autorizado",
  "vinculo_usuario",
  "papel",
  "concessao_papel",
  "papel_permissao",
  "unidade_territorial",
  "bairro",
  "quarteirao",
  "versao_unidade_territorial",
  "relacao_unidade_territorial",
  "imovel",
  "versao_cadastro_imovel",
  "associacao_imovel_territorio",
  "modalidade_versao",
  "ciclo",
  "planejamento",
  "atribuicao",
  "item_planejamento",
  "expediente",
  "visita",
  "pendencia_campo",
  "observacao_deposito",
  "catalogo_acoes_controle",
  "registro_acao_controle",
  "alvo_controle",
  "produto_insumo",
  "carga_produto",
  "aplicacao_produto",
  "decisao_gerencial",
  "ocorrencia",
  "tarefa",
  "evento_tarefa",
  "encaminhamento_ocorrencia",
  "evento_tratativa",
  "anexo",
  "politica_visibilidade",
  "sync_operacoes",
  "lote_sincronizacao",
  "item_lote_sincronizacao",
  "acao_ciclo",
  "movimentacao_estoque",
  "recipiente_coleta",
  "amostra",
  "movimento_amostra",
  "resultado_analise",
  "contagem_especime",
  "revisao_relatorio",
  "evento_revisao_relatorio",
  "morador_responsavel",
  "auditoria_privacidade",
  "service_client",
  "outbox_integracao",
] as const;

const tenantPredicate =
  "prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid";

const nonnegativeChecks = [
  {
    table: "visita",
    name: "ck_visita_precisao_nonnegative",
    expression: '"precisao" IS NULL OR "precisao" >= 0',
  },
  {
    table: "observacao_deposito",
    name: "ck_observacao_deposito_quantidade_a1_nonnegative",
    expression: '"quantidade_a1" IS NULL OR "quantidade_a1" >= 0',
  },
  {
    table: "observacao_deposito",
    name: "ck_observacao_deposito_quantidade_a2_nonnegative",
    expression: '"quantidade_a2" IS NULL OR "quantidade_a2" >= 0',
  },
  {
    table: "observacao_deposito",
    name: "ck_observacao_deposito_quantidade_b_nonnegative",
    expression: '"quantidade_b" IS NULL OR "quantidade_b" >= 0',
  },
  {
    table: "observacao_deposito",
    name: "ck_observacao_deposito_quantidade_c_nonnegative",
    expression: '"quantidade_c" IS NULL OR "quantidade_c" >= 0',
  },
  {
    table: "observacao_deposito",
    name: "ck_observacao_deposito_quantidade_d1_nonnegative",
    expression: '"quantidade_d1" IS NULL OR "quantidade_d1" >= 0',
  },
  {
    table: "observacao_deposito",
    name: "ck_observacao_deposito_quantidade_d2_nonnegative",
    expression: '"quantidade_d2" IS NULL OR "quantidade_d2" >= 0',
  },
  {
    table: "observacao_deposito",
    name: "ck_observacao_deposito_quantidade_e_nonnegative",
    expression: '"quantidade_e" IS NULL OR "quantidade_e" >= 0',
  },
  {
    table: "observacao_deposito",
    name: "ck_observacao_deposito_qtd_encontrados_nonnegative",
    expression: '"qtd_encontrados" IS NULL OR "qtd_encontrados" >= 0',
  },
  {
    table: "observacao_deposito",
    name: "ck_observacao_deposito_qtd_positivos_nonnegative",
    expression: '"qtd_positivos" IS NULL OR "qtd_positivos" >= 0',
  },
  {
    table: "alvo_controle",
    name: "ck_alvo_controle_qtd_alvos_nonnegative",
    expression: '"qtd_alvos" IS NULL OR "qtd_alvos" >= 0',
  },
  {
    table: "produto_insumo",
    name: "ck_produto_insumo_quantidade_estoque_nonnegative",
    expression: '"quantidade_estoque" IS NULL OR "quantidade_estoque" >= 0',
  },
  {
    table: "carga_produto",
    name: "ck_carga_produto_volume_calda_nonnegative",
    expression: '"volume_calda" IS NULL OR "volume_calda" >= 0',
  },
  {
    table: "aplicacao_produto",
    name: "ck_aplicacao_produto_quantidade_consumida_nonnegative",
    expression: '"quantidade_consumida" IS NULL OR "quantidade_consumida" >= 0',
  },
] as const;

const spatialIndexes = [
  { table: "bairro", name: "gist_bairro_geometria", column: "geometria" },
  {
    table: "quarteirao",
    name: "gist_quarteirao_geometria",
    column: "geometria",
  },
  {
    table: "versao_unidade_territorial",
    name: "gist_versao_unidade_territorial_geometria",
    column: "geometria",
  },
  { table: "visita", name: "gist_visita_posicao", column: "posicao" },
  {
    table: "ocorrencia",
    name: "gist_ocorrencia_geometria",
    column: "geometria",
  },
] as const;

function forceRowLevelSecurity(table: (typeof tenantTables)[number]) {
  return rawSql({
    id: `forceRowLevelSecurity.${table}`,
    label: `Force row-level security on ${table}`,
    operationClass: "additive",
    target: {
      id: "postgres",
      details: { schema: "public", objectType: "table", name: table },
    },
    precheck: [],
    execute: [
      {
        description: `force row-level security on ${table}`,
        sql: `ALTER TABLE "public"."${table}" FORCE ROW LEVEL SECURITY`,
      },
    ],
    postcheck: [],
  });
}

function addCustomDdl(id: string, description: string, statement: string) {
  return rawSql({
    id,
    label: description,
    operationClass: "additive",
    target: { id: "postgres" },
    precheck: [],
    execute: [{ description, sql: statement }],
    postcheck: [],
  });
}

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createExtension({ extension: "postgis" }),
      this.createSchema({ schema: "public" }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "desfecho_visita",
        members: ["TRABALHADO", "FECHADA", "RECUSADA", "DESOCUPADO"],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "prioridade_tarefa",
        members: ["LOW", "NORMAL", "HIGH", "URGENT"],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "status_compartilhamento",
        members: [
          "PENDENTE",
          "AUTORIZADO",
          "REVOGADO",
          "EXPIRADO",
          "REJEITADO",
        ],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "status_conteudo_visita",
        members: ["PENDENTE_VALIDACAO", "VALIDADO", "INVALIDADO"],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "status_encaminhamento",
        members: [
          "PENDENTE",
          "ENVIADO",
          "RECEBIDO",
          "RESOLVIDO",
          "REJEITADO",
          "FALHA",
          "REABERTO",
        ],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "status_envio_anexo",
        members: ["PENDENTE", "ENVIANDO", "ENVIADO", "FALHA"],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "status_expediente",
        members: ["ABERTA", "ENCERRADA", "SINCRONIZADA"],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "status_operacao_sync",
        members: [
          "RECEBIDA",
          "PENDENTE",
          "PROCESSANDO",
          "SINCRONIZADA",
          "REJEITADA",
          "CONFLITO",
          "FALHA",
        ],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "status_operacional",
        members: ["PENDENTE", "ATIVO", "SUSPENSO", "INATIVO", "ENCERRADO"],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "status_planejamento",
        members: ["RASCUNHO", "PUBLICADO", "ENCERRADO", "CANCELADO"],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "status_revisao_relatorio",
        members: [
          "EM_CONFERENCIA",
          "DEVOLVIDO",
          "CORRIGIDO_SIMULADO",
          "APROVADO_FECHADO",
          "REABERTO",
        ],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "status_saneamento",
        members: ["ABERTO", "EM_TRATATIVA", "RESOLVIDO", "CANCELADO"],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "status_tarefa",
        members: ["OPEN", "IN_PROGRESS", "AWAITING_APPROVAL", "APPROVED"],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "status_tratativa",
        members: ["ABERTA", "EM_ATENDIMENTO", "RESOLVIDA", "CANCELADA"],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "status_vinculo_aps",
        members: ["CONFIRMADO", "AMBIGUO", "INDISPONIVEL"],
      }),
      this.createNativeEnumType({
        schema: "public",
        typeName: "tipo_origem_tarefa",
        members: [
          "CYCLE_ACTION",
          "VISIT_RETURN",
          "REPORT_REVIEW",
          "TERRITORY_DIVERGENCE",
        ],
      }),
      this.createTable({
        schema: "public",
        table: "acao_ciclo",
        columns: [
          col("atualizada_em", "timestamptz(6)", {
            notNull: true,
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("autor_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("ciclo_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("criada_em", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("descricao", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prazo", "date", { codecRef: { codecId: "pg/date-string@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prioridade", "text", {
            notNull: true,
            default: lit("NORMAL"),
            codecRef: { codecId: "pg/text@1" },
          }),
          col("responsavel_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("status", "text", {
            notNull: true,
            default: lit("OPEN"),
            codecRef: { codecId: "pg/text@1" },
          }),
          col("territorio_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("tipo", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("titulo", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "alocacao_usuario",
        columns: [
          col("fim", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("inicio", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("secretaria_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("status", '"status_operacional"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_operacional" },
            },
          }),
          col("unidade_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("vinculo_usuario_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "alvo_controle",
        columns: [
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("observacao_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("qtd_alvos", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("registro_acao_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("tipo_alvo", "text", { codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "amostra",
        columns: [
          col("analisada_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("analise_iniciada_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("analista_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("codigo", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("coletada_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("coletada_por", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("container_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("estado", "text", {
            notNull: true,
            default: lit("COLETADA"),
            codecRef: { codecId: "pg/text@1" },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("imovel_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("observacao", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("operation_uuid", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("origem_sistema", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("recebida_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("recebida_por", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("resultado", "jsonb", { codecRef: { codecId: "pg/jsonb@1" } }),
          col("visita_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "anexo",
        columns: [
          col("autor_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("checksum", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("estado_envio", '"status_envio_anexo"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_envio_anexo" },
            },
          }),
          col("finalidade", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("object_key", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("ocorrencia_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("origem", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("original_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("tipo_mime", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("visita_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "aplicacao_produto",
        columns: [
          col("carga_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("produto_insumo_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("quantidade_consumida", "numeric(65,30)", {
            codecRef: {
              codecId: "pg/numeric-bignumber@1",
              typeParams: { precision: 65, scale: 30 },
            },
          }),
          col("registro_acao_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("unidade", "text", { codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "associacao_imovel_territorio",
        columns: [
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("imovel_versao_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("territorio_versao_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("tipo_vinculo", "text", { codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "atribuicao",
        columns: [
          col("fim", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("inicio", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("planejamento_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("responsavel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "auditoria_privacidade",
        columns: [
          col("action", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("actor_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("imovel_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("metadata", "jsonb", { codecRef: { codecId: "pg/jsonb@1" } }),
          col("occurred_at", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("outcome", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("reason_code", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("request_id", "text", { codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "bairro",
        columns: [
          col("codigo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("geometria", "geometry", {
            codecRef: { codecId: "sql/raw@1", typeParams: { sql: "geometry" } },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("municipio_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("nome", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("status", '"status_operacional"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_operacional" },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "carga_produto",
        columns: [
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("preparada_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("produto_insumo_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("referencia_lote", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("unidade", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("unidade_responsavel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("volume_calda", "numeric(65,30)", {
            codecRef: {
              codecId: "pg/numeric-bignumber@1",
              typeParams: { precision: 65, scale: 30 },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "catalogo_acoes_controle",
        columns: [
          col("ativo", "bool", { codecRef: { codecId: "pg/bool@1" } }),
          col("codigo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("descricao", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("exige_produto", "bool", { codecRef: { codecId: "pg/bool@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("nome", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("tipo", "text", { codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "ciclo",
        columns: [
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("periodo_fim", "date", {
            codecRef: { codecId: "pg/date-string@1" },
          }),
          col("periodo_inicio", "date", {
            codecRef: { codecId: "pg/date-string@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("regra_calendario_versao", "int4", {
            codecRef: { codecId: "pg/int4@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "compartilhamento_autorizado",
        columns: [
          col("aprovador_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("campos_permitidos", "jsonb", {
            codecRef: { codecId: "pg/jsonb@1" },
          }),
          col("escopo_registros", "jsonb", {
            codecRef: { codecId: "pg/jsonb@1" },
          }),
          col("estado", '"status_compartilhamento"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_compartilhamento" },
            },
          }),
          col("fim", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("finalidade", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("inicio", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("motivo_revogacao", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("secretaria_destino_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("secretaria_origem_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("tipo_recurso", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("unidade_destino_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("unidade_origem_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "concessao_papel",
        columns: [
          col("fim", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("finalidade", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("inicio", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("papel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("secretaria_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("territorio_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("unidade_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("vinculo_usuario_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "contagem_especime",
        columns: [
          col("especie", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("fase", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("quantidade", "int4", {
            notNull: true,
            codecRef: { codecId: "pg/int4@1" },
          }),
          col("resultado_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "decisao_gerencial",
        columns: [
          col("autor_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("orientacao", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("registrada_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "encaminhamento_ocorrencia",
        columns: [
          col("contrato", "jsonb", { codecRef: { codecId: "pg/jsonb@1" } }),
          col("contrato_dados_versao", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("enviado_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("ocorrencia_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("orgao_externo_destino", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("protocolo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("status", '"status_encaminhamento"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_encaminhamento" },
            },
          }),
          col("unidade_destino_id", "uuid", {
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "evento_revisao_relatorio",
        columns: [
          col("action", '"status_revisao_relatorio"', {
            notNull: true,
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_revisao_relatorio" },
            },
          }),
          col("actor_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("note", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("occurred_at", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("reason_code", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("review_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "evento_tarefa",
        columns: [
          col("autor_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("motivo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("ocorrido_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("tarefa_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("tipo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("visita_executada_id", "uuid", {
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "evento_tratativa",
        columns: [
          col("autor_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("encaminhamento_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("estado", '"status_encaminhamento"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_encaminhamento" },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("motivo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("ocorrido_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "expediente",
        columns: [
          col("data_atividade", "date", {
            codecRef: { codecId: "pg/date-string@1" },
          }),
          col("encerrada_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("iniciada_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("resumo_atividade", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("status_expediente", '"status_expediente"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_expediente" },
            },
          }),
          col("tipo_expediente", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("unidade_responsavel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("vinculo_usuario_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "imovel",
        columns: [
          col("bairro_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("codigo_local", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("municipio_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("origem_cadastro", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("quarteirao_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "item_lote_sincronizacao",
        columns: [
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("lote_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("operation_uuid", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("resultado", "jsonb", { codecRef: { codecId: "pg/jsonb@1" } }),
          col("sequencia", "int4", {
            notNull: true,
            codecRef: { codecId: "pg/int4@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "item_planejamento",
        columns: [
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("imovel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("planejamento_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("sequencia_percurso", "int4", {
            codecRef: { codecId: "pg/int4@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "lote_sincronizacao",
        columns: [
          col("actor_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("device_id", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("finalizado_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("recebido_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("status", '"status_operacao_sync"', {
            notNull: true,
            default: lit("PENDENTE"),
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_operacao_sync" },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "modalidade_versao",
        columns: [
          col("codigo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("periodicidade", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("regras_campos", "jsonb", {
            codecRef: { codecId: "pg/jsonb@1" },
          }),
          col("versao", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("vigencia", "daterange", {
            codecRef: {
              codecId: "sql/raw@1",
              typeParams: { sql: "daterange" },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "modulo",
        columns: [
          col("codigo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("nome", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("versao_contrato", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "morador_responsavel",
        columns: [
          col("atualizado_em", "timestamptz(6)", {
            notNull: true,
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("cns_ciphertext", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("cpf_blind_index", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("cpf_ciphertext", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("criado_em", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("fonte", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("fonte_atualizada_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("imovel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("nome_ciphertext", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("status_vinculo_aps", '"status_vinculo_aps"', {
            notNull: true,
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_vinculo_aps" },
            },
          }),
          col("telefone_ciphertext", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "movimentacao_estoque",
        columns: [
          col("actor_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("motivo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("ocorrido_em", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("produto_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("quantidade", "numeric(65,30)", {
            notNull: true,
            codecRef: {
              codecId: "pg/numeric-bignumber@1",
              typeParams: { precision: 65, scale: 30 },
            },
          }),
          col("referencia_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("saldo_anterior", "numeric(65,30)", {
            codecRef: {
              codecId: "pg/numeric-bignumber@1",
              typeParams: { precision: 65, scale: 30 },
            },
          }),
          col("saldo_resultante", "numeric(65,30)", {
            codecRef: {
              codecId: "pg/numeric-bignumber@1",
              typeParams: { precision: 65, scale: 30 },
            },
          }),
          col("tipo", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "movimento_amostra",
        columns: [
          col("actor_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("amostra_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("estado", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("observacao", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("ocorrido_em", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "municipio",
        columns: [
          col("codigo_ibge", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("nome", "text", { codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "observacao_deposito",
        columns: [
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("inspecionados", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("modo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("qtd_encontrados", "int4", {
            codecRef: { codecId: "pg/int4@1" },
          }),
          col("qtd_positivos", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("quantidade_a1", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("quantidade_a2", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("quantidade_b", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("quantidade_c", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("quantidade_d1", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("quantidade_d2", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("quantidade_e", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("referencia_local", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("visita_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "ocorrencia",
        columns: [
          col("autor_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("descricao", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("geometria", "geometry", {
            codecRef: { codecId: "sql/raw@1", typeParams: { sql: "geometry" } },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("local", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("registrada_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("sigilo", "bool", { codecRef: { codecId: "pg/bool@1" } }),
          col("status", '"status_saneamento"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_saneamento" },
            },
          }),
          col("tipo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("unidade_responsavel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("visita_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "outbox_integracao",
        columns: [
          col("aggregate_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("aggregate_type", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("attempts", "int4", {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: "pg/int4@1" },
          }),
          col("available_at", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("event_type", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("last_error", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("occurred_at", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("payload", "jsonb", {
            notNull: true,
            codecRef: { codecId: "pg/jsonb@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("published_at", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "papel",
        columns: [
          col("codigo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "papel_permissao",
        columns: [
          col("papel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("permissao_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [
          primaryKey(["prefeitura_id", "papel_id", "permissao_id"]),
        ],
      }),
      this.createTable({
        schema: "public",
        table: "pendencia_campo",
        columns: [
          col("estado", '"status_tratativa"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_tratativa" },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("motivo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prazo", "date", { codecRef: { codecId: "pg/date-string@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("visita_origem_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("visita_resolucao_id", "uuid", {
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "permissao",
        columns: [
          col("codigo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "planejamento",
        columns: [
          col("aprovador_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("ciclo_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("modalidade_versao_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("periodo", "daterange", {
            codecRef: {
              codecId: "sql/raw@1",
              typeParams: { sql: "daterange" },
            },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("status", '"status_planejamento"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_planejamento" },
            },
          }),
          col("territorio_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("unidade_responsavel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "plataforma",
        columns: [
          col("codigo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("criado_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("nome", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("status", '"status_operacional"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_operacional" },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "politica_visibilidade",
        columns: [
          col("dias_permitidos", "jsonb", {
            codecRef: { codecId: "pg/jsonb@1" },
          }),
          col("excecoes_ace_ids", "jsonb", {
            codecRef: { codecId: "pg/jsonb@1" },
          }),
          col("exibir_dados_morador_para_ace", "bool", {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: "pg/bool@1" },
          }),
          col("fim", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("horario_fim", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("horario_inicio", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("inicio", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("mascarar_cpf_para_ace", "bool", {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: "pg/bool@1" },
          }),
          col("modo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("responsavel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("territorio_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("unidade_responsavel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("versao", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("vigencia_ativa", "bool", {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: "pg/bool@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "prefeitura",
        columns: [
          col("criado_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("fuso_horario", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("identificador_institucional", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("municipio_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("nome_oficial", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("plataforma_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("status", '"status_operacional"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_operacional" },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "prefeitura_modulo",
        columns: [
          col("fim", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("inicio", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("modulo_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("status", '"status_operacional"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_operacional" },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "produto_insumo",
        columns: [
          col("ativo", "bool", { codecRef: { codecId: "pg/bool@1" } }),
          col("codigo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("descricao", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("estoque_minimo", "numeric(65,30)", {
            codecRef: {
              codecId: "pg/numeric-bignumber@1",
              typeParams: { precision: 65, scale: 30 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("nome", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("quantidade_estoque", "numeric(65,30)", {
            codecRef: {
              codecId: "pg/numeric-bignumber@1",
              typeParams: { precision: 65, scale: 30 },
            },
          }),
          col("tipo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("unidade_medida", "text", { codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "quarteirao",
        columns: [
          col("bairro_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("codigo_numero", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("geometria", "geometry", {
            codecRef: { codecId: "sql/raw@1", typeParams: { sql: "geometry" } },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("status", '"status_operacional"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_operacional" },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "recipiente_coleta",
        columns: [
          col("codigo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("criado_em", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("imovel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("tipo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("visita_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "registro_acao_controle",
        columns: [
          col("catalogo_acao_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("observacoes", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("realizada_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("visita_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "relacao_unidade_territorial",
        columns: [
          col("destino_versao_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("fim", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("inicio", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("origem_versao_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("tipo_relacao", "text", { codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "resultado_analise",
        columns: [
          col("amostra_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("analisada_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("analista_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("detalhe", "jsonb", { codecRef: { codecId: "pg/jsonb@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("observacao", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("resultado", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "revisao_relatorio",
        columns: [
          col("ace_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("ciclo_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("created_at", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("generated_at", "timestamptz(6)", {
            notNull: true,
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("generation_id", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("period_type", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("reference", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("reopened_reason", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("reviewed_at", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("reviewer_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("status", '"status_revisao_relatorio"', {
            notNull: true,
            default: lit("EM_CONFERENCIA"),
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_revisao_relatorio" },
            },
          }),
          col("template_version", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("updated_at", "timestamptz(6)", {
            notNull: true,
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "secretaria",
        columns: [
          col("codigo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("criado_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("identificador_institucional", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("nome", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("status", '"status_operacional"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_operacional" },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "service_client",
        columns: [
          col("ativo", "bool", {
            notNull: true,
            default: lit(true),
            codecRef: { codecId: "pg/bool@1" },
          }),
          col("client_id", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("criado_em", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("expiracao", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("plataforma_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("scopes", "jsonb", {
            notNull: true,
            codecRef: { codecId: "pg/jsonb@1" },
          }),
          col("secret_hash", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "sync_operacoes",
        columns: [
          col("actor_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("base_version", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("criado_em", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("device_id", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("lote_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("operation_uuid", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("payload_hash", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("processado_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("recebido_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("resource_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("resource_type", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("resposta", "jsonb", { codecRef: { codecId: "pg/jsonb@1" } }),
          col("status", '"status_operacao_sync"', {
            notNull: true,
            default: lit("PENDENTE"),
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_operacao_sync" },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "tarefa",
        columns: [
          col("aprovada_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("aprovada_por_id", "uuid", {
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("atribuicao_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("atualizada_em", "timestamptz(6)", {
            notNull: true,
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("autor_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("ciclo_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("concluida_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("criada_em", "timestamptz(6)", {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("decisao_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("descricao", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("estado", '"status_tarefa"', {
            notNull: true,
            default: lit("OPEN"),
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_tarefa" },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("modalidade", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("nota_revisao", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("ocorrencia_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("origem_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("prazo", "date", {
            notNull: true,
            codecRef: { codecId: "pg/date-string@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prioridade", '"prioridade_tarefa"', {
            notNull: true,
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "prioridade_tarefa" },
            },
          }),
          col("recursos", "jsonb", { codecRef: { codecId: "pg/jsonb@1" } }),
          col("tipo_origem", '"tipo_origem_tarefa"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "tipo_origem_tarefa" },
            },
          }),
          col("titulo", "text", {
            notNull: true,
            codecRef: { codecId: "pg/text@1" },
          }),
          col("visita_origem_id", "uuid", {
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "unidade_modulo",
        columns: [
          col("fim", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("inicio", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_modulo_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("status", '"status_operacional"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_operacional" },
            },
          }),
          col("unidade_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "unidade_organizacional",
        columns: [
          col("codigo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("fim", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("inicio", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("nome", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("secretaria_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("status", '"status_operacional"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_operacional" },
            },
          }),
          col("tipo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("unidade_pai_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "unidade_territorial",
        columns: [
          col("codigo_local", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("municipio_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("tipo", "text", { codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "usuario",
        columns: [
          col("ativo", "bool", { codecRef: { codecId: "pg/bool@1" } }),
          col("avatar_url", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("cpf_blind_index", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("cpf_ciphertext", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("email", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("identidade_externa", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("last_access_at", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("mfa_enabled", "bool", {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: "pg/bool@1" },
          }),
          col("nome", "text", { codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "versao_cadastro_imovel",
        columns: [
          col("complemento", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("imovel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("logradouro", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("municipio_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("numero", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("situacao", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("tipo", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("versao", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("vigencia", "daterange", {
            codecRef: {
              codecId: "sql/raw@1",
              typeParams: { sql: "daterange" },
            },
          }),
          col("zona", "text", { codecRef: { codecId: "pg/text@1" } }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "versao_configuracao_municipal",
        columns: [
          col("aprovador_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("autor_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("chave", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("modulo_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("parametros", "jsonb", { codecRef: { codecId: "pg/jsonb@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("unidade_id", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("versao", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("vigencia", "tstzrange", {
            codecRef: {
              codecId: "sql/raw@1",
              typeParams: { sql: "tstzrange" },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "versao_unidade_territorial",
        columns: [
          col("geometria", "geometry", {
            codecRef: { codecId: "sql/raw@1", typeParams: { sql: "geometry" } },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("nome", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("territorio_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("versao", "int4", { codecRef: { codecId: "pg/int4@1" } }),
          col("vigencia", "daterange", {
            codecRef: {
              codecId: "sql/raw@1",
              typeParams: { sql: "daterange" },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "vinculo_usuario",
        columns: [
          col("fim", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("funcoes_operacionais", "jsonb", {
            codecRef: { codecId: "pg/jsonb@1" },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("inicio", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("last_sync_at", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("status", '"status_operacional"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_operacional" },
            },
          }),
          col("usuario_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("vinculo_institucional", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createTable({
        schema: "public",
        table: "visita",
        columns: [
          col("acesso", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("autor_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("ciclo_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("data_ultima_tentativa", "date", {
            codecRef: { codecId: "pg/date-string@1" },
          }),
          col("datas_tentativas", "date[]", {
            codecRef: { codecId: "sql/raw@1", typeParams: { sql: "date[]" } },
          }),
          col("desfecho", '"desfecho_visita"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "desfecho_visita" },
            },
          }),
          col("digitador_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("expediente_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("imovel_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("item_planejamento_id", "uuid", {
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("lancada_em", "timestamptz(6)", {
            codecRef: {
              codecId: "pg/timestamptz-date@1",
              typeParams: { precision: 6 },
            },
          }),
          col("modalidade_versao_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("motivo_correcao", "text", {
            codecRef: { codecId: "pg/text@1" },
          }),
          col("observacoes", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("operation_uuid", "uuid", { codecRef: { codecId: "pg/uuid@1" } }),
          col("origem", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("origem_posicao", "text", { codecRef: { codecId: "pg/text@1" } }),
          col("posicao", "geometry(Point,4326)", {
            codecRef: {
              codecId: "sql/raw@1",
              typeParams: { sql: "geometry(Point,4326)" },
            },
          }),
          col("precisao", "numeric(65,30)", {
            codecRef: {
              codecId: "pg/numeric-bignumber@1",
              typeParams: { precision: 65, scale: 30 },
            },
          }),
          col("prefeitura_id", "uuid", {
            notNull: true,
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("retorno_de_visita_id", "uuid", {
            codecRef: { codecId: "pg/uuid@1" },
          }),
          col("status_conteudo", '"status_conteudo_visita"', {
            codecRef: {
              codecId: "pg/enum@1",
              typeParams: { typeName: "status_conteudo_visita" },
            },
          }),
        ],
        constraints: [primaryKey(["id"])],
      }),
      this.createIndex({
        schema: "public",
        table: "acao_ciclo",
        index: "acao_ciclo_prefeitura_id_ciclo_id_status_prazo_idx",
        columns: ["prefeitura_id", "ciclo_id", "status", "prazo"],
      }),
      this.createIndex({
        schema: "public",
        table: "acao_ciclo",
        index: "acao_ciclo_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "alocacao_usuario",
        index: "alocacao_usuario_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "alocacao_usuario",
        index: "alocacao_usuario_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "alvo_controle",
        index: "alvo_controle_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "alvo_controle",
        index: "alvo_controle_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "amostra",
        index: "amostra_prefeitura_id_codigo_key",
        columns: ["prefeitura_id", "codigo"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "amostra",
        index: "amostra_prefeitura_id_estado_coletada_em_idx",
        columns: ["prefeitura_id", "estado", "coletada_em"],
      }),
      this.createIndex({
        schema: "public",
        table: "amostra",
        index: "amostra_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "amostra",
        index: "amostra_prefeitura_id_operation_uuid_key",
        columns: ["prefeitura_id", "operation_uuid"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "anexo",
        index: "anexo_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "anexo",
        index: "anexo_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "aplicacao_produto",
        index: "aplicacao_produto_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "aplicacao_produto",
        index: "aplicacao_produto_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "associacao_imovel_territorio",
        index: "associacao_imovel_territorio_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "associacao_imovel_territorio",
        index: "associacao_imovel_territorio_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "associacao_imovel_territorio",
        index:
          "associacao_imovel_territorio_prefeitura_id_imovel_versao_id_key",
        columns: ["prefeitura_id", "imovel_versao_id", "territorio_versao_id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "atribuicao",
        index: "atribuicao_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "atribuicao",
        index: "atribuicao_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "atribuicao",
        index: "atribuicao_prefeitura_id_planejamento_id_responsavel_id_key",
        columns: ["prefeitura_id", "planejamento_id", "responsavel_id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "auditoria_privacidade",
        index: "auditoria_privacidade_prefeitura_id_actor_id_occurred_at_idx",
        columns: ["prefeitura_id", "actor_id", "occurred_at"],
      }),
      this.createIndex({
        schema: "public",
        table: "auditoria_privacidade",
        index: "auditoria_privacidade_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "auditoria_privacidade",
        index: "auditoria_privacidade_prefeitura_id_imovel_id_occurred_at_idx",
        columns: ["prefeitura_id", "imovel_id", "occurred_at"],
      }),
      this.createIndex({
        schema: "public",
        table: "bairro",
        index: "bairro_prefeitura_id_codigo_key",
        columns: ["prefeitura_id", "codigo"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "bairro",
        index: "bairro_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "bairro",
        index: "bairro_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "carga_produto",
        index: "carga_produto_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "carga_produto",
        index: "carga_produto_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "catalogo_acoes_controle",
        index: "catalogo_acoes_controle_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "catalogo_acoes_controle",
        index: "catalogo_acoes_controle_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "ciclo",
        index: "ciclo_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "ciclo",
        index: "ciclo_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "ciclo",
        index: "ciclo_prefeitura_id_periodo_inicio_periodo_fim_key",
        columns: ["prefeitura_id", "periodo_inicio", "periodo_fim"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "compartilhamento_autorizado",
        index: "compartilhamento_autorizado_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "compartilhamento_autorizado",
        index: "compartilhamento_autorizado_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "concessao_papel",
        index: "concessao_papel_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "concessao_papel",
        index: "concessao_papel_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "contagem_especime",
        index: "contagem_especime_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "contagem_especime",
        index: "contagem_especime_prefeitura_id_resultado_id_idx",
        columns: ["prefeitura_id", "resultado_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "decisao_gerencial",
        index: "decisao_gerencial_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "decisao_gerencial",
        index: "decisao_gerencial_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "encaminhamento_ocorrencia",
        index: "encaminhamento_ocorrencia_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "encaminhamento_ocorrencia",
        index: "encaminhamento_ocorrencia_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "evento_revisao_relatorio",
        index: "evento_revisao_relatorio_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "evento_revisao_relatorio",
        index:
          "evento_revisao_relatorio_prefeitura_id_review_id_occurred_a_idx",
        columns: ["prefeitura_id", "review_id", "occurred_at"],
      }),
      this.createIndex({
        schema: "public",
        table: "evento_tarefa",
        index: "evento_tarefa_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "evento_tarefa",
        index: "evento_tarefa_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "evento_tratativa",
        index: "evento_tratativa_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "evento_tratativa",
        index: "evento_tratativa_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "expediente",
        index: "expediente_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "expediente",
        index: "expediente_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "imovel",
        index: "imovel_prefeitura_id_codigo_local_key",
        columns: ["prefeitura_id", "codigo_local"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "imovel",
        index: "imovel_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "imovel",
        index: "imovel_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "item_lote_sincronizacao",
        index: "item_lote_sincronizacao_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "item_lote_sincronizacao",
        index: "item_lote_sincronizacao_prefeitura_id_lote_id_sequencia_key",
        columns: ["prefeitura_id", "lote_id", "sequencia"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "item_lote_sincronizacao",
        index: "item_lote_sincronizacao_prefeitura_id_operation_uuid_idx",
        columns: ["prefeitura_id", "operation_uuid"],
      }),
      this.createIndex({
        schema: "public",
        table: "item_planejamento",
        index: "item_planejamento_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "item_planejamento",
        index: "item_planejamento_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "item_planejamento",
        index: "item_planejamento_prefeitura_id_planejamento_id_imovel_id_key",
        columns: ["prefeitura_id", "planejamento_id", "imovel_id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "lote_sincronizacao",
        index: "lote_sincronizacao_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "lote_sincronizacao",
        index: "lote_sincronizacao_prefeitura_id_status_recebido_em_idx",
        columns: ["prefeitura_id", "status", "recebido_em"],
      }),
      this.createIndex({
        schema: "public",
        table: "modalidade_versao",
        index: "modalidade_versao_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "modalidade_versao",
        index: "modalidade_versao_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "morador_responsavel",
        index: "morador_responsavel_prefeitura_id_cpf_blind_index_key",
        columns: ["prefeitura_id", "cpf_blind_index"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "morador_responsavel",
        index: "morador_responsavel_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "morador_responsavel",
        index: "morador_responsavel_prefeitura_id_imovel_id_idx",
        columns: ["prefeitura_id", "imovel_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "movimentacao_estoque",
        index: "movimentacao_estoque_prefeitura_id_actor_id_ocorrido_em_idx",
        columns: ["prefeitura_id", "actor_id", "ocorrido_em"],
      }),
      this.createIndex({
        schema: "public",
        table: "movimentacao_estoque",
        index: "movimentacao_estoque_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "movimentacao_estoque",
        index: "movimentacao_estoque_prefeitura_id_produto_id_ocorrido_em_idx",
        columns: ["prefeitura_id", "produto_id", "ocorrido_em"],
      }),
      this.createIndex({
        schema: "public",
        table: "movimento_amostra",
        index: "movimento_amostra_prefeitura_id_amostra_id_ocorrido_em_idx",
        columns: ["prefeitura_id", "amostra_id", "ocorrido_em"],
      }),
      this.createIndex({
        schema: "public",
        table: "movimento_amostra",
        index: "movimento_amostra_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "municipio",
        index: "municipio_codigo_ibge_key",
        columns: ["codigo_ibge"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "observacao_deposito",
        index: "observacao_deposito_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "observacao_deposito",
        index: "observacao_deposito_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "ocorrencia",
        index: "ocorrencia_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "ocorrencia",
        index: "ocorrencia_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "outbox_integracao",
        index: "outbox_integracao_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "outbox_integracao",
        index: "outbox_integracao_prefeitura_id_published_at_available_at_idx",
        columns: ["prefeitura_id", "published_at", "available_at"],
      }),
      this.createIndex({
        schema: "public",
        table: "papel",
        index: "papel_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "papel",
        index: "papel_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "papel_permissao",
        index: "papel_permissao_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "pendencia_campo",
        index: "pendencia_campo_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "pendencia_campo",
        index: "pendencia_campo_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "planejamento",
        index: "planejamento_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "planejamento",
        index: "planejamento_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "planejamento",
        index:
          "planejamento_prefeitura_id_unidade_responsavel_id_ciclo_id__key",
        columns: [
          "prefeitura_id",
          "unidade_responsavel_id",
          "ciclo_id",
          "modalidade_versao_id",
          "territorio_id",
        ],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "politica_visibilidade",
        index: "politica_visibilidade_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "politica_visibilidade",
        index: "politica_visibilidade_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "prefeitura",
        index: "prefeitura_identificador_institucional_key",
        columns: ["identificador_institucional"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "prefeitura_modulo",
        index: "prefeitura_modulo_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "prefeitura_modulo",
        index: "prefeitura_modulo_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "produto_insumo",
        index: "produto_insumo_prefeitura_id_codigo_key",
        columns: ["prefeitura_id", "codigo"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "produto_insumo",
        index: "produto_insumo_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "produto_insumo",
        index: "produto_insumo_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "quarteirao",
        index: "quarteirao_prefeitura_id_bairro_id_codigo_numero_key",
        columns: ["prefeitura_id", "bairro_id", "codigo_numero"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "quarteirao",
        index: "quarteirao_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "quarteirao",
        index: "quarteirao_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "recipiente_coleta",
        index: "recipiente_coleta_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "recipiente_coleta",
        index: "recipiente_coleta_prefeitura_id_imovel_id_idx",
        columns: ["prefeitura_id", "imovel_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "registro_acao_controle",
        index: "registro_acao_controle_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "registro_acao_controle",
        index: "registro_acao_controle_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "relacao_unidade_territorial",
        index: "relacao_unidade_territorial_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "relacao_unidade_territorial",
        index: "relacao_unidade_territorial_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "resultado_analise",
        index: "resultado_analise_prefeitura_id_amostra_id_key",
        columns: ["prefeitura_id", "amostra_id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "resultado_analise",
        index: "resultado_analise_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "resultado_analise",
        index: "resultado_analise_prefeitura_id_resultado_analisada_em_idx",
        columns: ["prefeitura_id", "resultado", "analisada_em"],
      }),
      this.createIndex({
        schema: "public",
        table: "revisao_relatorio",
        index:
          "revisao_relatorio_prefeitura_id_ciclo_id_period_type_refere_idx",
        columns: [
          "prefeitura_id",
          "ciclo_id",
          "period_type",
          "reference",
          "status",
        ],
      }),
      this.createIndex({
        schema: "public",
        table: "revisao_relatorio",
        index: "revisao_relatorio_prefeitura_id_generation_id_key",
        columns: ["prefeitura_id", "generation_id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "revisao_relatorio",
        index: "revisao_relatorio_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "secretaria",
        index: "secretaria_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "secretaria",
        index: "secretaria_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "service_client",
        index: "service_client_client_id_key",
        columns: ["client_id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "service_client",
        index: "service_client_prefeitura_id_ativo_idx",
        columns: ["prefeitura_id", "ativo"],
      }),
      this.createIndex({
        schema: "public",
        table: "service_client",
        index: "service_client_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "sync_operacoes",
        index: "sync_operacoes_prefeitura_id_actor_id_criado_em_idx",
        columns: ["prefeitura_id", "actor_id", "criado_em"],
      }),
      this.createIndex({
        schema: "public",
        table: "sync_operacoes",
        index: "sync_operacoes_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "sync_operacoes",
        index: "sync_operacoes_prefeitura_id_operation_uuid_key",
        columns: ["prefeitura_id", "operation_uuid"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "sync_operacoes",
        index: "sync_operacoes_prefeitura_id_status_criado_em_idx",
        columns: ["prefeitura_id", "status", "criado_em"],
      }),
      this.createIndex({
        schema: "public",
        table: "tarefa",
        index: "tarefa_prefeitura_id_atribuicao_id_estado_idx",
        columns: ["prefeitura_id", "atribuicao_id", "estado"],
      }),
      this.createIndex({
        schema: "public",
        table: "tarefa",
        index: "tarefa_prefeitura_id_ciclo_id_estado_prazo_idx",
        columns: ["prefeitura_id", "ciclo_id", "estado", "prazo"],
      }),
      this.createIndex({
        schema: "public",
        table: "tarefa",
        index: "tarefa_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "tarefa",
        index: "tarefa_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "unidade_modulo",
        index: "unidade_modulo_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "unidade_modulo",
        index: "unidade_modulo_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "unidade_organizacional",
        index: "unidade_organizacional_prefeitura_id_codigo_key",
        columns: ["prefeitura_id", "codigo"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "unidade_organizacional",
        index: "unidade_organizacional_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "unidade_organizacional",
        index: "unidade_organizacional_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "unidade_territorial",
        index: "unidade_territorial_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "unidade_territorial",
        index: "unidade_territorial_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "unidade_territorial",
        index: "unidade_territorial_prefeitura_id_tipo_codigo_local_key",
        columns: ["prefeitura_id", "tipo", "codigo_local"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "usuario",
        index: "usuario_cpf_blind_index_key",
        columns: ["cpf_blind_index"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "usuario",
        index: "usuario_identidade_externa_key",
        columns: ["identidade_externa"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "versao_cadastro_imovel",
        index: "versao_cadastro_imovel_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "versao_cadastro_imovel",
        index: "versao_cadastro_imovel_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "versao_cadastro_imovel",
        index: "versao_cadastro_imovel_prefeitura_id_imovel_id_versao_key",
        columns: ["prefeitura_id", "imovel_id", "versao"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "versao_configuracao_municipal",
        index: "versao_configuracao_municipal_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "versao_configuracao_municipal",
        index: "versao_configuracao_municipal_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "versao_unidade_territorial",
        index: "versao_unidade_territorial_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "versao_unidade_territorial",
        index: "versao_unidade_territorial_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "versao_unidade_territorial",
        index:
          "versao_unidade_territorial_prefeitura_id_territorio_id_vers_key",
        columns: ["prefeitura_id", "territorio_id", "versao"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "vinculo_usuario",
        index: "vinculo_usuario_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "vinculo_usuario",
        index: "vinculo_usuario_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "vinculo_usuario",
        index: "vinculo_usuario_prefeitura_id_usuario_id_key",
        columns: ["prefeitura_id", "usuario_id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "visita",
        index: "visita_prefeitura_id_id_key",
        columns: ["prefeitura_id", "id"],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: "public",
        table: "visita",
        index: "visita_prefeitura_id_idx",
        columns: ["prefeitura_id"],
      }),
      this.createIndex({
        schema: "public",
        table: "visita",
        index: "visita_prefeitura_id_operation_uuid_key",
        columns: ["prefeitura_id", "operation_uuid"],
        extras: { unique: true },
      }),
      this.addForeignKey({
        schema: "public",
        table: "acao_ciclo",
        foreignKey: {
          name: "acao_ciclo_prefeitura_id_ciclo_id_fkey",
          columns: ["prefeitura_id", "ciclo_id"],
          references: {
            schema: "public",
            table: "ciclo",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "acao_ciclo",
        foreignKey: {
          name: "acao_ciclo_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "acao_ciclo",
        foreignKey: {
          name: "acao_ciclo_prefeitura_id_autor_id_fkey",
          columns: ["prefeitura_id", "autor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "acao_ciclo",
        foreignKey: {
          name: "acao_ciclo_prefeitura_id_responsavel_id_fkey",
          columns: ["prefeitura_id", "responsavel_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "acao_ciclo",
        foreignKey: {
          name: "acao_ciclo_prefeitura_id_territorio_id_fkey",
          columns: ["prefeitura_id", "territorio_id"],
          references: {
            schema: "public",
            table: "unidade_territorial",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "alocacao_usuario",
        foreignKey: {
          name: "alocacao_usuario_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "alocacao_usuario",
        foreignKey: {
          name: "alocacao_usuario_prefeitura_id_secretaria_id_fkey",
          columns: ["prefeitura_id", "secretaria_id"],
          references: {
            schema: "public",
            table: "secretaria",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "alvo_controle",
        foreignKey: {
          name: "alvo_controle_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "amostra",
        foreignKey: {
          name: "amostra_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "amostra",
        foreignKey: {
          name: "amostra_prefeitura_id_operation_uuid_fkey",
          columns: ["prefeitura_id", "operation_uuid"],
          references: {
            schema: "public",
            table: "sync_operacoes",
            columns: ["prefeitura_id", "operation_uuid"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "amostra",
        foreignKey: {
          name: "amostra_prefeitura_id_analista_id_fkey",
          columns: ["prefeitura_id", "analista_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "amostra",
        foreignKey: {
          name: "amostra_prefeitura_id_coletada_por_fkey",
          columns: ["prefeitura_id", "coletada_por"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "amostra",
        foreignKey: {
          name: "amostra_prefeitura_id_container_id_fkey",
          columns: ["prefeitura_id", "container_id"],
          references: {
            schema: "public",
            table: "recipiente_coleta",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "amostra",
        foreignKey: {
          name: "amostra_prefeitura_id_imovel_id_fkey",
          columns: ["prefeitura_id", "imovel_id"],
          references: {
            schema: "public",
            table: "imovel",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "amostra",
        foreignKey: {
          name: "amostra_prefeitura_id_recebida_por_fkey",
          columns: ["prefeitura_id", "recebida_por"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "amostra",
        foreignKey: {
          name: "amostra_prefeitura_id_visita_id_fkey",
          columns: ["prefeitura_id", "visita_id"],
          references: {
            schema: "public",
            table: "visita",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "anexo",
        foreignKey: {
          name: "anexo_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "anexo",
        foreignKey: {
          name: "anexo_prefeitura_id_autor_id_fkey",
          columns: ["prefeitura_id", "autor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "anexo",
        foreignKey: {
          name: "anexo_prefeitura_id_original_id_fkey",
          columns: ["prefeitura_id", "original_id"],
          references: {
            schema: "public",
            table: "anexo",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "aplicacao_produto",
        foreignKey: {
          name: "aplicacao_produto_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "associacao_imovel_territorio",
        foreignKey: {
          name: "associacao_imovel_territorio_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "atribuicao",
        foreignKey: {
          name: "atribuicao_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "auditoria_privacidade",
        foreignKey: {
          name: "auditoria_privacidade_prefeitura_id_actor_id_fkey",
          columns: ["prefeitura_id", "actor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "auditoria_privacidade",
        foreignKey: {
          name: "auditoria_privacidade_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "auditoria_privacidade",
        foreignKey: {
          name: "auditoria_privacidade_prefeitura_id_imovel_id_fkey",
          columns: ["prefeitura_id", "imovel_id"],
          references: {
            schema: "public",
            table: "imovel",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "bairro",
        foreignKey: {
          name: "bairro_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "bairro",
        foreignKey: {
          name: "bairro_municipio_id_fkey",
          columns: ["municipio_id"],
          references: { schema: "public", table: "municipio", columns: ["id"] },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "carga_produto",
        foreignKey: {
          name: "carga_produto_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "catalogo_acoes_controle",
        foreignKey: {
          name: "catalogo_acoes_controle_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "ciclo",
        foreignKey: {
          name: "ciclo_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "compartilhamento_autorizado",
        foreignKey: {
          name: "compartilhamento_autorizado_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "compartilhamento_autorizado",
        foreignKey: {
          name: "compartilhamento_autorizado_prefeitura_id_aprovador_id_fkey",
          columns: ["prefeitura_id", "aprovador_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "compartilhamento_autorizado",
        foreignKey: {
          name: "compartilhamento_autorizado_prefeitura_id_secretaria_desti_fkey",
          columns: ["prefeitura_id", "secretaria_destino_id"],
          references: {
            schema: "public",
            table: "secretaria",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "compartilhamento_autorizado",
        foreignKey: {
          name: "compartilhamento_autorizado_prefeitura_id_secretaria_orige_fkey",
          columns: ["prefeitura_id", "secretaria_origem_id"],
          references: {
            schema: "public",
            table: "secretaria",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "concessao_papel",
        foreignKey: {
          name: "concessao_papel_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "concessao_papel",
        foreignKey: {
          name: "concessao_papel_prefeitura_id_secretaria_id_fkey",
          columns: ["prefeitura_id", "secretaria_id"],
          references: {
            schema: "public",
            table: "secretaria",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "contagem_especime",
        foreignKey: {
          name: "contagem_especime_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "contagem_especime",
        foreignKey: {
          name: "contagem_especime_prefeitura_id_resultado_id_fkey",
          columns: ["prefeitura_id", "resultado_id"],
          references: {
            schema: "public",
            table: "resultado_analise",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "decisao_gerencial",
        foreignKey: {
          name: "decisao_gerencial_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "encaminhamento_ocorrencia",
        foreignKey: {
          name: "encaminhamento_ocorrencia_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "encaminhamento_ocorrencia",
        foreignKey: {
          name: "encaminhamento_ocorrencia_prefeitura_id_unidade_destino_id_fkey",
          columns: ["prefeitura_id", "unidade_destino_id"],
          references: {
            schema: "public",
            table: "unidade_organizacional",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "evento_revisao_relatorio",
        foreignKey: {
          name: "evento_revisao_relatorio_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "evento_revisao_relatorio",
        foreignKey: {
          name: "evento_revisao_relatorio_prefeitura_id_review_id_fkey",
          columns: ["prefeitura_id", "review_id"],
          references: {
            schema: "public",
            table: "revisao_relatorio",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "evento_revisao_relatorio",
        foreignKey: {
          name: "evento_revisao_relatorio_prefeitura_id_actor_id_fkey",
          columns: ["prefeitura_id", "actor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "evento_tarefa",
        foreignKey: {
          name: "evento_tarefa_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "evento_tarefa",
        foreignKey: {
          name: "evento_tarefa_prefeitura_id_autor_id_fkey",
          columns: ["prefeitura_id", "autor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "evento_tarefa",
        foreignKey: {
          name: "evento_tarefa_prefeitura_id_visita_executada_id_fkey",
          columns: ["prefeitura_id", "visita_executada_id"],
          references: {
            schema: "public",
            table: "visita",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "evento_tratativa",
        foreignKey: {
          name: "evento_tratativa_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "evento_tratativa",
        foreignKey: {
          name: "evento_tratativa_prefeitura_id_autor_id_fkey",
          columns: ["prefeitura_id", "autor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "expediente",
        foreignKey: {
          name: "expediente_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "imovel",
        foreignKey: {
          name: "imovel_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "imovel",
        foreignKey: {
          name: "imovel_municipio_id_fkey",
          columns: ["municipio_id"],
          references: { schema: "public", table: "municipio", columns: ["id"] },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "imovel",
        foreignKey: {
          name: "imovel_prefeitura_id_bairro_id_fkey",
          columns: ["prefeitura_id", "bairro_id"],
          references: {
            schema: "public",
            table: "bairro",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "imovel",
        foreignKey: {
          name: "imovel_prefeitura_id_quarteirao_id_fkey",
          columns: ["prefeitura_id", "quarteirao_id"],
          references: {
            schema: "public",
            table: "quarteirao",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "item_lote_sincronizacao",
        foreignKey: {
          name: "item_lote_sincronizacao_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "item_lote_sincronizacao",
        foreignKey: {
          name: "item_lote_sincronizacao_prefeitura_id_lote_id_fkey",
          columns: ["prefeitura_id", "lote_id"],
          references: {
            schema: "public",
            table: "lote_sincronizacao",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "item_lote_sincronizacao",
        foreignKey: {
          name: "item_lote_sincronizacao_prefeitura_id_operation_uuid_fkey",
          columns: ["prefeitura_id", "operation_uuid"],
          references: {
            schema: "public",
            table: "sync_operacoes",
            columns: ["prefeitura_id", "operation_uuid"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "item_planejamento",
        foreignKey: {
          name: "item_planejamento_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "lote_sincronizacao",
        foreignKey: {
          name: "lote_sincronizacao_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "lote_sincronizacao",
        foreignKey: {
          name: "lote_sincronizacao_prefeitura_id_actor_id_fkey",
          columns: ["prefeitura_id", "actor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "modalidade_versao",
        foreignKey: {
          name: "modalidade_versao_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "morador_responsavel",
        foreignKey: {
          name: "morador_responsavel_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "morador_responsavel",
        foreignKey: {
          name: "morador_responsavel_prefeitura_id_imovel_id_fkey",
          columns: ["prefeitura_id", "imovel_id"],
          references: {
            schema: "public",
            table: "imovel",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "movimentacao_estoque",
        foreignKey: {
          name: "movimentacao_estoque_prefeitura_id_actor_id_fkey",
          columns: ["prefeitura_id", "actor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "movimentacao_estoque",
        foreignKey: {
          name: "movimentacao_estoque_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "movimentacao_estoque",
        foreignKey: {
          name: "movimentacao_estoque_prefeitura_id_produto_id_fkey",
          columns: ["prefeitura_id", "produto_id"],
          references: {
            schema: "public",
            table: "produto_insumo",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "movimento_amostra",
        foreignKey: {
          name: "movimento_amostra_prefeitura_id_amostra_id_fkey",
          columns: ["prefeitura_id", "amostra_id"],
          references: {
            schema: "public",
            table: "amostra",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "movimento_amostra",
        foreignKey: {
          name: "movimento_amostra_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "movimento_amostra",
        foreignKey: {
          name: "movimento_amostra_prefeitura_id_actor_id_fkey",
          columns: ["prefeitura_id", "actor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "observacao_deposito",
        foreignKey: {
          name: "observacao_deposito_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "ocorrencia",
        foreignKey: {
          name: "ocorrencia_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "ocorrencia",
        foreignKey: {
          name: "ocorrencia_prefeitura_id_autor_id_fkey",
          columns: ["prefeitura_id", "autor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "outbox_integracao",
        foreignKey: {
          name: "outbox_integracao_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "papel",
        foreignKey: {
          name: "papel_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "papel_permissao",
        foreignKey: {
          name: "papel_permissao_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "pendencia_campo",
        foreignKey: {
          name: "pendencia_campo_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "planejamento",
        foreignKey: {
          name: "planejamento_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "planejamento",
        foreignKey: {
          name: "planejamento_prefeitura_id_aprovador_id_fkey",
          columns: ["prefeitura_id", "aprovador_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "politica_visibilidade",
        foreignKey: {
          name: "politica_visibilidade_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "politica_visibilidade",
        foreignKey: {
          name: "politica_visibilidade_prefeitura_id_responsavel_id_fkey",
          columns: ["prefeitura_id", "responsavel_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "politica_visibilidade",
        foreignKey: {
          name: "politica_visibilidade_prefeitura_id_territorio_id_fkey",
          columns: ["prefeitura_id", "territorio_id"],
          references: {
            schema: "public",
            table: "unidade_territorial",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "prefeitura",
        foreignKey: {
          name: "prefeitura_municipio_id_fkey",
          columns: ["municipio_id"],
          references: { schema: "public", table: "municipio", columns: ["id"] },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "prefeitura",
        foreignKey: {
          name: "prefeitura_plataforma_id_fkey",
          columns: ["plataforma_id"],
          references: {
            schema: "public",
            table: "plataforma",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "prefeitura_modulo",
        foreignKey: {
          name: "prefeitura_modulo_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "produto_insumo",
        foreignKey: {
          name: "produto_insumo_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "quarteirao",
        foreignKey: {
          name: "quarteirao_prefeitura_id_bairro_id_fkey",
          columns: ["prefeitura_id", "bairro_id"],
          references: {
            schema: "public",
            table: "bairro",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "quarteirao",
        foreignKey: {
          name: "quarteirao_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "recipiente_coleta",
        foreignKey: {
          name: "recipiente_coleta_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "recipiente_coleta",
        foreignKey: {
          name: "recipiente_coleta_prefeitura_id_imovel_id_fkey",
          columns: ["prefeitura_id", "imovel_id"],
          references: {
            schema: "public",
            table: "imovel",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "recipiente_coleta",
        foreignKey: {
          name: "recipiente_coleta_prefeitura_id_visita_id_fkey",
          columns: ["prefeitura_id", "visita_id"],
          references: {
            schema: "public",
            table: "visita",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "registro_acao_controle",
        foreignKey: {
          name: "registro_acao_controle_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "registro_acao_controle",
        foreignKey: {
          name: "registro_acao_controle_prefeitura_id_catalogo_acao_id_fkey",
          columns: ["prefeitura_id", "catalogo_acao_id"],
          references: {
            schema: "public",
            table: "catalogo_acoes_controle",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "relacao_unidade_territorial",
        foreignKey: {
          name: "relacao_unidade_territorial_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "resultado_analise",
        foreignKey: {
          name: "resultado_analise_prefeitura_id_amostra_id_fkey",
          columns: ["prefeitura_id", "amostra_id"],
          references: {
            schema: "public",
            table: "amostra",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "resultado_analise",
        foreignKey: {
          name: "resultado_analise_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "revisao_relatorio",
        foreignKey: {
          name: "revisao_relatorio_prefeitura_id_ciclo_id_fkey",
          columns: ["prefeitura_id", "ciclo_id"],
          references: {
            schema: "public",
            table: "ciclo",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "revisao_relatorio",
        foreignKey: {
          name: "revisao_relatorio_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "revisao_relatorio",
        foreignKey: {
          name: "revisao_relatorio_prefeitura_id_ace_id_fkey",
          columns: ["prefeitura_id", "ace_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "revisao_relatorio",
        foreignKey: {
          name: "revisao_relatorio_prefeitura_id_reviewer_id_fkey",
          columns: ["prefeitura_id", "reviewer_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "secretaria",
        foreignKey: {
          name: "secretaria_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "service_client",
        foreignKey: {
          name: "service_client_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "service_client",
        foreignKey: {
          name: "service_client_plataforma_id_fkey",
          columns: ["plataforma_id"],
          references: {
            schema: "public",
            table: "plataforma",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "sync_operacoes",
        foreignKey: {
          name: "sync_operacoes_prefeitura_id_actor_id_fkey",
          columns: ["prefeitura_id", "actor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "sync_operacoes",
        foreignKey: {
          name: "sync_operacoes_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "sync_operacoes",
        foreignKey: {
          name: "sync_operacoes_prefeitura_id_lote_id_fkey",
          columns: ["prefeitura_id", "lote_id"],
          references: {
            schema: "public",
            table: "lote_sincronizacao",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "tarefa",
        foreignKey: {
          name: "tarefa_prefeitura_id_atribuicao_id_fkey",
          columns: ["prefeitura_id", "atribuicao_id"],
          references: {
            schema: "public",
            table: "atribuicao",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "tarefa",
        foreignKey: {
          name: "tarefa_prefeitura_id_ciclo_id_fkey",
          columns: ["prefeitura_id", "ciclo_id"],
          references: {
            schema: "public",
            table: "ciclo",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "tarefa",
        foreignKey: {
          name: "tarefa_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "tarefa",
        foreignKey: {
          name: "tarefa_prefeitura_id_aprovada_por_id_fkey",
          columns: ["prefeitura_id", "aprovada_por_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "tarefa",
        foreignKey: {
          name: "tarefa_prefeitura_id_autor_id_fkey",
          columns: ["prefeitura_id", "autor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "tarefa",
        foreignKey: {
          name: "tarefa_prefeitura_id_visita_origem_id_fkey",
          columns: ["prefeitura_id", "visita_origem_id"],
          references: {
            schema: "public",
            table: "visita",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "unidade_modulo",
        foreignKey: {
          name: "unidade_modulo_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "unidade_organizacional",
        foreignKey: {
          name: "unidade_organizacional_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "unidade_organizacional",
        foreignKey: {
          name: "unidade_organizacional_prefeitura_id_secretaria_id_fkey",
          columns: ["prefeitura_id", "secretaria_id"],
          references: {
            schema: "public",
            table: "secretaria",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "unidade_organizacional",
        foreignKey: {
          name: "unidade_organizacional_prefeitura_id_unidade_pai_id_fkey",
          columns: ["prefeitura_id", "unidade_pai_id"],
          references: {
            schema: "public",
            table: "unidade_organizacional",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "unidade_territorial",
        foreignKey: {
          name: "unidade_territorial_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "versao_cadastro_imovel",
        foreignKey: {
          name: "versao_cadastro_imovel_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "versao_configuracao_municipal",
        foreignKey: {
          name: "versao_configuracao_municipal_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "versao_configuracao_municipal",
        foreignKey: {
          name: "versao_configuracao_municipal_modulo_id_fkey",
          columns: ["modulo_id"],
          references: { schema: "public", table: "modulo", columns: ["id"] },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "versao_configuracao_municipal",
        foreignKey: {
          name: "versao_configuracao_municipal_prefeitura_id_aprovador_id_fkey",
          columns: ["prefeitura_id", "aprovador_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "versao_configuracao_municipal",
        foreignKey: {
          name: "versao_configuracao_municipal_prefeitura_id_autor_id_fkey",
          columns: ["prefeitura_id", "autor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "versao_unidade_territorial",
        foreignKey: {
          name: "versao_unidade_territorial_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "vinculo_usuario",
        foreignKey: {
          name: "vinculo_usuario_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "vinculo_usuario",
        foreignKey: {
          name: "vinculo_usuario_usuario_id_fkey",
          columns: ["usuario_id"],
          references: { schema: "public", table: "usuario", columns: ["id"] },
          onDelete: "restrict",
          onUpdate: "cascade",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "visita",
        foreignKey: {
          name: "visita_prefeitura_id_fkey",
          columns: ["prefeitura_id"],
          references: {
            schema: "public",
            table: "prefeitura",
            columns: ["id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "visita",
        foreignKey: {
          name: "visita_prefeitura_id_operation_uuid_fkey",
          columns: ["prefeitura_id", "operation_uuid"],
          references: {
            schema: "public",
            table: "sync_operacoes",
            columns: ["prefeitura_id", "operation_uuid"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "visita",
        foreignKey: {
          name: "visita_prefeitura_id_autor_id_fkey",
          columns: ["prefeitura_id", "autor_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "visita",
        foreignKey: {
          name: "visita_prefeitura_id_ciclo_id_fkey",
          columns: ["prefeitura_id", "ciclo_id"],
          references: {
            schema: "public",
            table: "ciclo",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "visita",
        foreignKey: {
          name: "visita_prefeitura_id_digitador_id_fkey",
          columns: ["prefeitura_id", "digitador_id"],
          references: {
            schema: "public",
            table: "vinculo_usuario",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "visita",
        foreignKey: {
          name: "visita_prefeitura_id_expediente_id_fkey",
          columns: ["prefeitura_id", "expediente_id"],
          references: {
            schema: "public",
            table: "expediente",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "visita",
        foreignKey: {
          name: "visita_prefeitura_id_item_planejamento_id_fkey",
          columns: ["prefeitura_id", "item_planejamento_id"],
          references: {
            schema: "public",
            table: "item_planejamento",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "visita",
        foreignKey: {
          name: "visita_prefeitura_id_modalidade_versao_id_fkey",
          columns: ["prefeitura_id", "modalidade_versao_id"],
          references: {
            schema: "public",
            table: "modalidade_versao",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      this.addForeignKey({
        schema: "public",
        table: "visita",
        foreignKey: {
          name: "visita_prefeitura_id_retorno_de_visita_id_fkey",
          columns: ["prefeitura_id", "retorno_de_visita_id"],
          references: {
            schema: "public",
            table: "visita",
            columns: ["prefeitura_id", "id"],
          },
          onDelete: "restrict",
          onUpdate: "restrict",
        },
      }),
      ...nonnegativeChecks.map(({ table, name, expression }) =>
        this.addCheckConstraint({
          schema: "public",
          table,
          constraint: name,
          expression,
        }),
      ),
      ...spatialIndexes.map(({ table, name, column }) =>
        this.createIndex({
          schema: "public",
          table,
          index: name,
          columns: [column],
          extras: { type: "gist" },
        }),
      ),
      addCustomDdl(
        "cycleGuard.unidadeOrganizacional.function",
        "Create organizational-unit cycle guard function",
        `CREATE OR REPLACE FUNCTION impedir_ciclo_unidade_organizacional() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.unidade_pai_id IS NULL THEN RETURN NEW; END IF; IF NEW.unidade_pai_id = NEW.id THEN RAISE EXCEPTION 'Ciclo na hierarquia de unidade organizacional' USING ERRCODE = '23514'; END IF; IF EXISTS (WITH RECURSIVE ancestrais(id, unidade_pai_id) AS (SELECT id, unidade_pai_id FROM unidade_organizacional WHERE id = NEW.unidade_pai_id AND prefeitura_id = NEW.prefeitura_id UNION SELECT u.id, u.unidade_pai_id FROM unidade_organizacional u JOIN ancestrais a ON u.id = a.unidade_pai_id AND u.prefeitura_id = NEW.prefeitura_id) SELECT 1 FROM ancestrais WHERE id = NEW.id) THEN RAISE EXCEPTION 'Ciclo na hierarquia de unidade organizacional' USING ERRCODE = '23514'; END IF; RETURN NEW; END $$`,
      ),
      addCustomDdl(
        "cycleGuard.unidadeOrganizacional.trigger",
        "Create organizational-unit cycle guard trigger",
        "CREATE TRIGGER trg_impedir_ciclo_unidade_organizacional BEFORE INSERT OR UPDATE OF unidade_pai_id ON unidade_organizacional FOR EACH ROW EXECUTE FUNCTION impedir_ciclo_unidade_organizacional()",
      ),
      addCustomDdl(
        "cycleGuard.visita.function",
        "Create visit-return cycle guard function",
        `CREATE OR REPLACE FUNCTION impedir_ciclo_retorno_visita() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.retorno_de_visita_id IS NULL THEN RETURN NEW; END IF; IF NEW.retorno_de_visita_id = NEW.id THEN RAISE EXCEPTION 'Ciclo na cadeia de retorno de visita' USING ERRCODE = '23514'; END IF; IF EXISTS (WITH RECURSIVE cadeia(id, retorno_de_visita_id) AS (SELECT id, retorno_de_visita_id FROM visita WHERE id = NEW.retorno_de_visita_id AND prefeitura_id = NEW.prefeitura_id UNION SELECT v.id, v.retorno_de_visita_id FROM visita v JOIN cadeia c ON v.id = c.retorno_de_visita_id AND v.prefeitura_id = NEW.prefeitura_id WHERE v.retorno_de_visita_id IS NOT NULL) SELECT 1 FROM cadeia WHERE id = NEW.id) THEN RAISE EXCEPTION 'Ciclo na cadeia de retorno de visita' USING ERRCODE = '23514'; END IF; RETURN NEW; END $$`,
      ),
      addCustomDdl(
        "cycleGuard.visita.trigger",
        "Create visit-return cycle guard trigger",
        "CREATE TRIGGER trg_impedir_ciclo_retorno_visita BEFORE INSERT OR UPDATE OF retorno_de_visita_id ON visita FOR EACH ROW EXECUTE FUNCTION impedir_ciclo_retorno_visita()",
      ),
      ...tenantTables.flatMap((table) => [
        this.enableRowLevelSecurity({ schema: "public", table }),
        forceRowLevelSecurity(table),
        this.createRlsPolicy({
          schema: "public",
          table,
          policy: {
            naming: {
              kind: "wire",
              prefix: `tenant_scope_${table}`,
              hash: "3f56d175",
            },
            namespaceId: "public",
            tableName: table,
            operation: "all",
            roles: ["PUBLIC"],
            permissive: true,
            using: tenantPredicate,
            withCheck: tenantPredicate,
          },
        }),
      ]),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
