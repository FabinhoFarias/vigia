/**
 * Metadados de persistência alinhados às entidades e FKs de
 * database/schema/modelo-relacional.json. O JSON segue sendo a documentação
 * canônica; este arquivo contém apenas as constraints necessárias ao mock.
 */
export const relationalEntityNames = [
  "plataforma",
  "prefeitura",
  "secretaria",
  "unidade_organizacional",
  "alocacao_usuario",
  "modulo",
  "prefeitura_modulo",
  "unidade_modulo",
  "versao_configuracao_municipal",
  "compartilhamento_autorizado",
  "usuario",
  "vinculo_usuario",
  "papel",
  "concessao_papel",
  "permissao",
  "papel_permissao",
  "politica_visibilidade",
  "municipio",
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
  "anexo",
  "ocorrencia",
  "observacao_deposito",
  "catalogo_acoes_controle",
  "registro_acao_controle",
  "alvo_controle",
  "produto_insumo",
  "carga_produto",
  "aplicacao_produto",
  "tarefa",
  "evento_tarefa",
  "encaminhamento_ocorrencia",
  "evento_tratativa",
  "decisao_gerencial",
] as const;

export type RelationalEntityName = (typeof relationalEntityNames)[number];

export interface ForeignKeyDefinition {
  table: RelationalEntityName;
  field: string;
  target: RelationalEntityName;
  optional?: boolean;
}

export const relationalForeignKeys: readonly ForeignKeyDefinition[] = [
  { table: "vinculo_usuario", field: "usuario_id", target: "usuario" },
  { table: "prefeitura", field: "plataforma_id", target: "plataforma" },
  { table: "prefeitura", field: "municipio_id", target: "municipio" },
  {
    table: "unidade_organizacional",
    field: "unidade_pai_id",
    target: "unidade_organizacional",
    optional: true,
  },
  {
    table: "unidade_organizacional",
    field: "secretaria_id",
    target: "secretaria",
  },
  { table: "alocacao_usuario", field: "secretaria_id", target: "secretaria" },
  {
    table: "versao_configuracao_municipal",
    field: "modulo_id",
    target: "modulo",
  },
  {
    table: "versao_configuracao_municipal",
    field: "autor_id",
    target: "vinculo_usuario",
  },
  {
    table: "versao_configuracao_municipal",
    field: "aprovador_id",
    target: "vinculo_usuario",
  },
  {
    table: "compartilhamento_autorizado",
    field: "secretaria_origem_id",
    target: "secretaria",
  },
  {
    table: "compartilhamento_autorizado",
    field: "secretaria_destino_id",
    target: "secretaria",
  },
  {
    table: "compartilhamento_autorizado",
    field: "aprovador_id",
    target: "vinculo_usuario",
  },
  { table: "concessao_papel", field: "secretaria_id", target: "secretaria" },
  { table: "bairro", field: "municipio_id", target: "municipio" },
  { table: "quarteirao", field: "bairro_id", target: "bairro" },
  {
    table: "unidade_territorial",
    field: "municipio_id",
    target: "municipio",
  },
  {
    table: "versao_unidade_territorial",
    field: "territorio_id",
    target: "unidade_territorial",
  },
  { table: "imovel", field: "municipio_id", target: "municipio" },
  { table: "imovel", field: "bairro_id", target: "bairro" },
  { table: "imovel", field: "quarteirao_id", target: "quarteirao" },
  {
    table: "versao_cadastro_imovel",
    field: "imovel_id",
    target: "imovel",
  },
  {
    table: "versao_cadastro_imovel",
    field: "municipio_id",
    target: "municipio",
  },
  {
    table: "associacao_imovel_territorio",
    field: "imovel_versao_id",
    target: "versao_cadastro_imovel",
  },
  {
    table: "associacao_imovel_territorio",
    field: "territorio_versao_id",
    target: "versao_unidade_territorial",
  },
  {
    table: "planejamento",
    field: "unidade_responsavel_id",
    target: "unidade_organizacional",
  },
  {
    table: "planejamento",
    field: "ciclo_id",
    target: "ciclo",
  },
  {
    table: "planejamento",
    field: "modalidade_versao_id",
    target: "modalidade_versao",
  },
  {
    table: "planejamento",
    field: "territorio_id",
    target: "unidade_territorial",
  },
  {
    table: "planejamento",
    field: "aprovador_id",
    target: "vinculo_usuario",
    optional: true,
  },
  { table: "atribuicao", field: "planejamento_id", target: "planejamento" },
  { table: "atribuicao", field: "responsavel_id", target: "vinculo_usuario" },
  {
    table: "item_planejamento",
    field: "planejamento_id",
    target: "planejamento",
  },
  { table: "item_planejamento", field: "imovel_id", target: "imovel" },
  {
    table: "visita",
    field: "retorno_de_visita_id",
    target: "visita",
    optional: true,
  },
  { table: "visita", field: "ciclo_id", target: "ciclo" },
  { table: "visita", field: "expediente_id", target: "expediente" },
  {
    table: "visita",
    field: "item_planejamento_id",
    target: "item_planejamento",
    optional: true,
  },
  {
    table: "visita",
    field: "modalidade_versao_id",
    target: "modalidade_versao",
  },
  { table: "visita", field: "autor_id", target: "vinculo_usuario" },
  { table: "visita", field: "digitador_id", target: "vinculo_usuario" },
  {
    table: "registro_acao_controle",
    field: "catalogo_acao_id",
    target: "catalogo_acoes_controle",
  },
  { table: "ocorrencia", field: "autor_id", target: "vinculo_usuario" },
  { table: "tarefa", field: "visita_origem_id", target: "visita" },
  { table: "tarefa", field: "atribuicao_id", target: "atribuicao" },
  { table: "evento_tarefa", field: "autor_id", target: "vinculo_usuario" },
  { table: "evento_tarefa", field: "visita_executada_id", target: "visita" },
  {
    table: "encaminhamento_ocorrencia",
    field: "unidade_destino_id",
    target: "unidade_organizacional",
  },
  { table: "evento_tratativa", field: "autor_id", target: "vinculo_usuario" },
  { table: "anexo", field: "autor_id", target: "vinculo_usuario" },
  { table: "anexo", field: "original_id", target: "anexo", optional: true },
  {
    table: "politica_visibilidade",
    field: "territorio_id",
    target: "unidade_territorial",
  },
  {
    table: "politica_visibilidade",
    field: "responsavel_id",
    target: "vinculo_usuario",
  },
];

export const relationalUniqueKeys: Partial<
  Record<RelationalEntityName, readonly (readonly string[])[]>
> = {
  prefeitura: [["identificador_institucional"]],
  unidade_organizacional: [["prefeitura_id", "codigo"]],
  municipio: [["codigo_ibge"]],
  usuario: [["identidade_externa"]],
  vinculo_usuario: [["prefeitura_id", "usuario_id"]],
  bairro: [["prefeitura_id", "codigo"]],
  quarteirao: [["prefeitura_id", "bairro_id", "codigo_numero"]],
  unidade_territorial: [["prefeitura_id", "tipo", "codigo_local"]],
  versao_unidade_territorial: [["prefeitura_id", "territorio_id", "versao"]],
  imovel: [["prefeitura_id", "codigo_local"]],
  versao_cadastro_imovel: [["prefeitura_id", "imovel_id", "versao"]],
  associacao_imovel_territorio: [
    ["prefeitura_id", "imovel_versao_id", "territorio_versao_id"],
  ],
  ciclo: [["prefeitura_id", "periodo_inicio", "periodo_fim"]],
  planejamento: [
    [
      "prefeitura_id",
      "unidade_responsavel_id",
      "ciclo_id",
      "modalidade_versao_id",
      "territorio_id",
    ],
  ],
  atribuicao: [["prefeitura_id", "planejamento_id", "responsavel_id"]],
  item_planejamento: [["prefeitura_id", "planejamento_id", "imovel_id"]],
  visita: [["prefeitura_id", "operation_uuid"]],
  produto_insumo: [["prefeitura_id", "codigo"]],
};
