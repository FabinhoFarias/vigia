-- Schema físico gerado a partir do catálogo lógico. PostgreSQL 16 + PostGIS.

CREATE EXTENSION IF NOT EXISTS postgis;

DO $$ BEGIN CREATE TYPE "status_operacional" AS ENUM ('PENDENTE', 'ATIVO', 'SUSPENSO', 'INATIVO', 'ENCERRADO'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "status_planejamento" AS ENUM ('RASCUNHO', 'PUBLICADO', 'ENCERRADO', 'CANCELADO'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "status_expediente" AS ENUM ('ABERTA', 'ENCERRADA', 'SINCRONIZADA'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "status_conteudo_visita" AS ENUM ('PENDENTE_VALIDACAO', 'VALIDADO', 'INVALIDADO'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "status_tratativa" AS ENUM ('ABERTA', 'EM_ATENDIMENTO', 'RESOLVIDA', 'CANCELADA'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "status_encaminhamento" AS ENUM ('PENDENTE', 'ENVIADO', 'RECEBIDO', 'RESOLVIDO', 'REJEITADO', 'FALHA', 'REABERTO'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "status_compartilhamento" AS ENUM ('PENDENTE', 'AUTORIZADO', 'REVOGADO', 'EXPIRADO', 'REJEITADO'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN CREATE TYPE "status_envio_anexo" AS ENUM ('PENDENTE', 'ENVIANDO', 'ENVIADO', 'FALHA'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "plataforma" (
  "id" UUID NOT NULL,
  "codigo" TEXT,
  "nome" TEXT,
  "status" "status_operacional",
  "criado_em" TIMESTAMPTZ(6),
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "secretaria" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "nome" TEXT,
  "identificador_institucional" TEXT,
  "status" "status_operacional",
  "criado_em" TIMESTAMPTZ(6),
  "codigo" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "prefeitura" (
  "id" UUID NOT NULL,
  "plataforma_id" UUID NOT NULL,
  "municipio_id" UUID NOT NULL,
  "nome_oficial" TEXT,
  "identificador_institucional" TEXT,
  "status" "status_operacional",
  "fuso_horario" TEXT,
  "criado_em" TIMESTAMPTZ(6),
  PRIMARY KEY ("id"),
  UNIQUE ("identificador_institucional")
);

CREATE TABLE IF NOT EXISTS "unidade_organizacional" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "unidade_pai_id" UUID,
  "secretaria_id" UUID NOT NULL,
  "tipo" TEXT,
  "codigo" TEXT,
  "nome" TEXT,
  "status" "status_operacional",
  "inicio" TIMESTAMPTZ(6),
  "fim" TIMESTAMPTZ(6),
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "codigo")
);

CREATE TABLE IF NOT EXISTS "alocacao_usuario" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "vinculo_usuario_id" UUID NOT NULL,
  "secretaria_id" UUID NOT NULL,
  "unidade_id" UUID,
  "inicio" TIMESTAMPTZ(6),
  "fim" TIMESTAMPTZ(6),
  "status" "status_operacional",
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "modulo" (
  "id" UUID NOT NULL,
  "codigo" TEXT,
  "nome" TEXT,
  "versao_contrato" TEXT,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "prefeitura_modulo" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "modulo_id" UUID NOT NULL,
  "status" "status_operacional",
  "inicio" TIMESTAMPTZ(6),
  "fim" TIMESTAMPTZ(6),
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "unidade_modulo" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "prefeitura_modulo_id" UUID NOT NULL,
  "unidade_id" UUID NOT NULL,
  "status" "status_operacional",
  "inicio" TIMESTAMPTZ(6),
  "fim" TIMESTAMPTZ(6),
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "versao_configuracao_municipal" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "unidade_id" UUID,
  "modulo_id" UUID NOT NULL,
  "chave" TEXT,
  "versao" INTEGER,
  "parametros" JSONB,
  "vigencia" TSTZRANGE,
  "autor_id" UUID NOT NULL,
  "aprovador_id" UUID NOT NULL,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "compartilhamento_autorizado" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "unidade_origem_id" UUID NOT NULL,
  "unidade_destino_id" UUID NOT NULL,
  "secretaria_origem_id" UUID NOT NULL,
  "secretaria_destino_id" UUID NOT NULL,
  "tipo_recurso" TEXT,
  "escopo_registros" JSONB,
  "campos_permitidos" JSONB,
  "finalidade" TEXT,
  "aprovador_id" UUID NOT NULL,
  "inicio" TIMESTAMPTZ(6),
  "fim" TIMESTAMPTZ(6),
  "estado" "status_compartilhamento",
  "motivo_revogacao" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "municipio" (
  "id" UUID NOT NULL,
  "codigo_ibge" TEXT,
  "nome" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("codigo_ibge")
);

CREATE TABLE IF NOT EXISTS "usuario" (
  "id" UUID NOT NULL,
  "identidade_externa" TEXT,
  "nome" TEXT,
  "ativo" BOOLEAN,
  PRIMARY KEY ("id"),
  UNIQUE ("identidade_externa")
);

CREATE TABLE IF NOT EXISTS "vinculo_usuario" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "usuario_id" UUID NOT NULL,
  "inicio" TIMESTAMPTZ(6),
  "fim" TIMESTAMPTZ(6),
  "status" "status_operacional",
  "vinculo_institucional" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "usuario_id")
);

CREATE TABLE IF NOT EXISTS "papel" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "codigo" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "concessao_papel" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "vinculo_usuario_id" UUID NOT NULL,
  "papel_id" UUID NOT NULL,
  "secretaria_id" UUID NOT NULL,
  "territorio_id" UUID,
  "inicio" TIMESTAMPTZ(6),
  "fim" TIMESTAMPTZ(6),
  "unidade_id" UUID,
  "finalidade" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "permissao" (
  "id" UUID NOT NULL,
  "codigo" TEXT,
  PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "papel_permissao" (
  "papel_id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "permissao_id" UUID NOT NULL,
  PRIMARY KEY ("prefeitura_id", "papel_id", "permissao_id")
);

CREATE TABLE IF NOT EXISTS "unidade_territorial" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "tipo" TEXT,
  "codigo_local" TEXT,
  "municipio_id" UUID NOT NULL,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "tipo", "codigo_local")
);

CREATE TABLE IF NOT EXISTS "bairro" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "municipio_id" UUID NOT NULL,
  "codigo" TEXT,
  "nome" TEXT,
  "geometria" geometry,
  "status" "status_operacional",
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "codigo")
);

CREATE TABLE IF NOT EXISTS "quarteirao" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "bairro_id" UUID NOT NULL,
  "codigo_numero" INTEGER,
  "geometria" geometry,
  "status" "status_operacional",
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "bairro_id", "codigo_numero")
);

CREATE TABLE IF NOT EXISTS "versao_unidade_territorial" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "territorio_id" UUID NOT NULL,
  "versao" INTEGER,
  "nome" TEXT,
  "geometria" geometry,
  "vigencia" DATERANGE,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "territorio_id", "versao")
);

CREATE TABLE IF NOT EXISTS "relacao_unidade_territorial" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "origem_versao_id" UUID NOT NULL,
  "destino_versao_id" UUID NOT NULL,
  "tipo_relacao" TEXT,
  "inicio" TIMESTAMPTZ(6),
  "fim" TIMESTAMPTZ(6),
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "imovel" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "municipio_id" UUID NOT NULL,
  "bairro_id" UUID NOT NULL,
  "quarteirao_id" UUID NOT NULL,
  "codigo_local" TEXT,
  "origem_cadastro" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "codigo_local")
);

CREATE TABLE IF NOT EXISTS "versao_cadastro_imovel" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "imovel_id" UUID NOT NULL,
  "versao" INTEGER,
  "logradouro" TEXT,
  "numero" TEXT,
  "complemento" TEXT,
  "tipo" TEXT,
  "situacao" TEXT,
  "zona" TEXT,
  "vigencia" DATERANGE,
  "municipio_id" UUID NOT NULL,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "imovel_id", "versao")
);

CREATE TABLE IF NOT EXISTS "associacao_imovel_territorio" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "imovel_versao_id" UUID NOT NULL,
  "territorio_versao_id" UUID NOT NULL,
  "tipo_vinculo" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "imovel_versao_id", "territorio_versao_id")
);

CREATE TABLE IF NOT EXISTS "modalidade_versao" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "codigo" TEXT,
  "versao" INTEGER,
  "regras_campos" JSONB,
  "vigencia" DATERANGE,
  "periodicidade" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "ciclo" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "periodo_inicio" DATE,
  "periodo_fim" DATE,
  "regra_calendario_versao" INTEGER,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "periodo_inicio", "periodo_fim")
);

CREATE TABLE IF NOT EXISTS "planejamento" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "unidade_responsavel_id" UUID NOT NULL,
  "ciclo_id" UUID,
  "modalidade_versao_id" UUID NOT NULL,
  "territorio_id" UUID NOT NULL,
  "aprovador_id" UUID,
  "status" "status_planejamento",
  "periodo" DATERANGE,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "unidade_responsavel_id", "ciclo_id", "modalidade_versao_id", "territorio_id")
);

CREATE TABLE IF NOT EXISTS "atribuicao" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "planejamento_id" UUID NOT NULL,
  "responsavel_id" UUID NOT NULL,
  "inicio" TIMESTAMPTZ(6),
  "fim" TIMESTAMPTZ(6),
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "planejamento_id", "responsavel_id")
);

CREATE TABLE IF NOT EXISTS "item_planejamento" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "planejamento_id" UUID NOT NULL,
  "imovel_id" UUID NOT NULL,
  "sequencia_percurso" INTEGER,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "planejamento_id", "imovel_id")
);

CREATE TABLE IF NOT EXISTS "expediente" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "unidade_responsavel_id" UUID NOT NULL,
  "vinculo_usuario_id" UUID NOT NULL,
  "data_atividade" DATE,
  "tipo_expediente" TEXT,
  "status_expediente" "status_expediente",
  "iniciada_em" TIMESTAMPTZ(6),
  "encerrada_em" TIMESTAMPTZ(6),
  "resumo_atividade" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "visita" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "imovel_id" UUID NOT NULL,
  "retorno_de_visita_id" UUID,
  "ciclo_id" UUID NOT NULL,
  "expediente_id" UUID NOT NULL,
  "item_planejamento_id" UUID,
  "modalidade_versao_id" UUID NOT NULL,
  "autor_id" UUID NOT NULL,
  "digitador_id" UUID NOT NULL,
  "datas_tentativas" DATE[],
  "data_ultima_tentativa" DATE,
  "lancada_em" TIMESTAMPTZ(6),
  "acesso" TEXT,
  "origem" TEXT,
  "status_conteudo" "status_conteudo_visita",
  "posicao" geometry(Point,4326),
  "origem_posicao" TEXT,
  "precisao" NUMERIC,
  "observacoes" TEXT,
  "motivo_correcao" TEXT,
  "operation_uuid" UUID,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "operation_uuid"),
  CHECK ("precisao" IS NULL OR "precisao" >= 0)
);

CREATE TABLE IF NOT EXISTS "pendencia_campo" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "visita_origem_id" UUID NOT NULL,
  "visita_resolucao_id" UUID,
  "motivo" TEXT,
  "estado" "status_tratativa",
  "prazo" DATE,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "observacao_deposito" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "visita_id" UUID NOT NULL,
  "modo" TEXT,
  "referencia_local" TEXT,
  "quantidade_a1" INTEGER,
  "quantidade_a2" INTEGER,
  "quantidade_b" INTEGER,
  "quantidade_c" INTEGER,
  "quantidade_d1" INTEGER,
  "quantidade_d2" INTEGER,
  "quantidade_e" INTEGER,
  "qtd_encontrados" INTEGER,
  "inspecionados" INTEGER,
  "qtd_positivos" INTEGER,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  CHECK ("quantidade_a1" IS NULL OR "quantidade_a1" >= 0),
  CHECK ("quantidade_a2" IS NULL OR "quantidade_a2" >= 0),
  CHECK ("quantidade_b" IS NULL OR "quantidade_b" >= 0),
  CHECK ("quantidade_c" IS NULL OR "quantidade_c" >= 0),
  CHECK ("quantidade_d1" IS NULL OR "quantidade_d1" >= 0),
  CHECK ("quantidade_d2" IS NULL OR "quantidade_d2" >= 0),
  CHECK ("quantidade_e" IS NULL OR "quantidade_e" >= 0),
  CHECK ("qtd_encontrados" IS NULL OR "qtd_encontrados" >= 0),
  CHECK ("qtd_positivos" IS NULL OR "qtd_positivos" >= 0)
);

CREATE TABLE IF NOT EXISTS "catalogo_acoes_controle" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "codigo" TEXT,
  "nome" TEXT,
  "descricao" TEXT,
  "tipo" TEXT,
  "exige_produto" BOOLEAN,
  "ativo" BOOLEAN,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "registro_acao_controle" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "visita_id" UUID NOT NULL,
  "catalogo_acao_id" UUID NOT NULL,
  "realizada_em" TIMESTAMPTZ(6),
  "observacoes" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "alvo_controle" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "registro_acao_id" UUID NOT NULL,
  "observacao_id" UUID,
  "qtd_alvos" INTEGER,
  "tipo_alvo" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  CHECK ("qtd_alvos" IS NULL OR "qtd_alvos" >= 0)
);

CREATE TABLE IF NOT EXISTS "produto_insumo" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "codigo" TEXT,
  "nome" TEXT,
  "descricao" TEXT,
  "tipo" TEXT,
  "unidade_medida" TEXT,
  "quantidade_estoque" NUMERIC,
  "estoque_minimo" NUMERIC,
  "ativo" BOOLEAN,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  UNIQUE ("prefeitura_id", "codigo"),
  CHECK ("quantidade_estoque" IS NULL OR "quantidade_estoque" >= 0)
);

CREATE TABLE IF NOT EXISTS "carga_produto" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "unidade_responsavel_id" UUID NOT NULL,
  "produto_insumo_id" UUID NOT NULL,
  "preparada_em" TIMESTAMPTZ(6),
  "volume_calda" NUMERIC,
  "unidade" TEXT,
  "referencia_lote" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  CHECK ("volume_calda" IS NULL OR "volume_calda" >= 0)
);

CREATE TABLE IF NOT EXISTS "aplicacao_produto" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "registro_acao_id" UUID NOT NULL,
  "produto_insumo_id" UUID NOT NULL,
  "carga_id" UUID,
  "quantidade_consumida" NUMERIC,
  "unidade" TEXT,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id"),
  CHECK ("quantidade_consumida" IS NULL OR "quantidade_consumida" >= 0)
);

CREATE TABLE IF NOT EXISTS "decisao_gerencial" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "autor_id" UUID NOT NULL,
  "orientacao" TEXT,
  "registrada_em" TIMESTAMPTZ(6),
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "ocorrencia" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "unidade_responsavel_id" UUID NOT NULL,
  "visita_id" UUID,
  "tipo" TEXT,
  "descricao" TEXT,
  "sigilo" BOOLEAN,
  "local" TEXT,
  "geometria" geometry,
  "autor_id" UUID NOT NULL,
  "status" "status_tratativa",
  "registrada_em" TIMESTAMPTZ(6),
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "tarefa" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "decisao_id" UUID,
  "ocorrencia_id" UUID,
  "visita_origem_id" UUID,
  "atribuicao_id" UUID NOT NULL,
  "modalidade" TEXT,
  "prazo" DATE,
  "recursos" JSONB,
  "prioridade" TEXT,
  "estado" "status_tratativa",
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "evento_tarefa" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "tarefa_id" UUID NOT NULL,
  "autor_id" UUID NOT NULL,
  "tipo" TEXT,
  "ocorrido_em" TIMESTAMPTZ(6),
  "motivo" TEXT,
  "visita_executada_id" UUID,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "encaminhamento_ocorrencia" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "ocorrencia_id" UUID NOT NULL,
  "unidade_destino_id" UUID,
  "contrato_dados_versao" TEXT,
  "protocolo" TEXT,
  "status" "status_encaminhamento",
  "enviado_em" TIMESTAMPTZ(6),
  "orgao_externo_destino" TEXT,
  "contrato" JSONB,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "evento_tratativa" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "encaminhamento_id" UUID NOT NULL,
  "autor_id" UUID NOT NULL,
  "estado" "status_encaminhamento",
  "motivo" TEXT,
  "ocorrido_em" TIMESTAMPTZ(6),
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "anexo" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "visita_id" UUID,
  "ocorrencia_id" UUID,
  "object_key" TEXT,
  "checksum" TEXT,
  "tipo_mime" TEXT,
  "autor_id" UUID NOT NULL,
  "origem" TEXT,
  "finalidade" TEXT,
  "estado_envio" "status_envio_anexo",
  "original_id" UUID,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

CREATE TABLE IF NOT EXISTS "politica_visibilidade" (
  "id" UUID NOT NULL,
  "prefeitura_id" UUID NOT NULL,
  "unidade_responsavel_id" UUID NOT NULL,
  "territorio_id" UUID,
  "modo" TEXT,
  "versao" INTEGER,
  "inicio" TIMESTAMPTZ(6),
  "fim" TIMESTAMPTZ(6),
  "responsavel_id" UUID NOT NULL,
  PRIMARY KEY ("id"),
  UNIQUE ("prefeitura_id", "id")
);

DO $$ BEGIN ALTER TABLE "prefeitura" ADD CONSTRAINT "fk_prefeitura_plataforma_id" FOREIGN KEY ("plataforma_id") REFERENCES "plataforma" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "prefeitura" ADD CONSTRAINT "fk_prefeitura_municipio_id" FOREIGN KEY ("municipio_id") REFERENCES "municipio" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "unidade_organizacional" ADD CONSTRAINT "fk_unidade_organizacional_unidade_pai_id" FOREIGN KEY ("prefeitura_id", "unidade_pai_id") REFERENCES "unidade_organizacional" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "unidade_organizacional" ADD CONSTRAINT "fk_unidade_organizacional_secretaria_id" FOREIGN KEY ("prefeitura_id", "secretaria_id") REFERENCES "secretaria" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "alocacao_usuario" ADD CONSTRAINT "fk_alocacao_usuario_secretaria_id" FOREIGN KEY ("prefeitura_id", "secretaria_id") REFERENCES "secretaria" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "versao_configuracao_municipal" ADD CONSTRAINT "fk_versao_configuracao_municipal_modulo_id" FOREIGN KEY ("modulo_id") REFERENCES "modulo" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "versao_configuracao_municipal" ADD CONSTRAINT "fk_versao_configuracao_municipal_autor_id" FOREIGN KEY ("prefeitura_id", "autor_id") REFERENCES "vinculo_usuario" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "versao_configuracao_municipal" ADD CONSTRAINT "fk_versao_configuracao_municipal_aprovador_id" FOREIGN KEY ("prefeitura_id", "aprovador_id") REFERENCES "vinculo_usuario" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "compartilhamento_autorizado" ADD CONSTRAINT "fk_compartilhamento_autorizado_secretaria_origem_id" FOREIGN KEY ("prefeitura_id", "secretaria_origem_id") REFERENCES "secretaria" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "compartilhamento_autorizado" ADD CONSTRAINT "fk_compartilhamento_autorizado_secretaria_destino_id" FOREIGN KEY ("prefeitura_id", "secretaria_destino_id") REFERENCES "secretaria" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "compartilhamento_autorizado" ADD CONSTRAINT "fk_compartilhamento_autorizado_aprovador_id" FOREIGN KEY ("prefeitura_id", "aprovador_id") REFERENCES "vinculo_usuario" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "concessao_papel" ADD CONSTRAINT "fk_concessao_papel_secretaria_id" FOREIGN KEY ("prefeitura_id", "secretaria_id") REFERENCES "secretaria" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "bairro" ADD CONSTRAINT "fk_bairro_municipio_id" FOREIGN KEY ("municipio_id") REFERENCES "municipio" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "quarteirao" ADD CONSTRAINT "fk_quarteirao_bairro_id" FOREIGN KEY ("prefeitura_id", "bairro_id") REFERENCES "bairro" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "imovel" ADD CONSTRAINT "fk_imovel_municipio_id" FOREIGN KEY ("municipio_id") REFERENCES "municipio" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "imovel" ADD CONSTRAINT "fk_imovel_bairro_id" FOREIGN KEY ("prefeitura_id", "bairro_id") REFERENCES "bairro" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "imovel" ADD CONSTRAINT "fk_imovel_quarteirao_id" FOREIGN KEY ("prefeitura_id", "quarteirao_id") REFERENCES "quarteirao" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "planejamento" ADD CONSTRAINT "fk_planejamento_aprovador_id" FOREIGN KEY ("prefeitura_id", "aprovador_id") REFERENCES "vinculo_usuario" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "visita" ADD CONSTRAINT "fk_visita_retorno_de_visita_id" FOREIGN KEY ("prefeitura_id", "retorno_de_visita_id") REFERENCES "visita" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "visita" ADD CONSTRAINT "fk_visita_ciclo_id" FOREIGN KEY ("prefeitura_id", "ciclo_id") REFERENCES "ciclo" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "visita" ADD CONSTRAINT "fk_visita_expediente_id" FOREIGN KEY ("prefeitura_id", "expediente_id") REFERENCES "expediente" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "visita" ADD CONSTRAINT "fk_visita_item_planejamento_id" FOREIGN KEY ("prefeitura_id", "item_planejamento_id") REFERENCES "item_planejamento" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "visita" ADD CONSTRAINT "fk_visita_modalidade_versao_id" FOREIGN KEY ("prefeitura_id", "modalidade_versao_id") REFERENCES "modalidade_versao" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "visita" ADD CONSTRAINT "fk_visita_autor_id" FOREIGN KEY ("prefeitura_id", "autor_id") REFERENCES "vinculo_usuario" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "visita" ADD CONSTRAINT "fk_visita_digitador_id" FOREIGN KEY ("prefeitura_id", "digitador_id") REFERENCES "vinculo_usuario" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "registro_acao_controle" ADD CONSTRAINT "fk_registro_acao_controle_catalogo_acao_id" FOREIGN KEY ("prefeitura_id", "catalogo_acao_id") REFERENCES "catalogo_acoes_controle" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "ocorrencia" ADD CONSTRAINT "fk_ocorrencia_autor_id" FOREIGN KEY ("prefeitura_id", "autor_id") REFERENCES "vinculo_usuario" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "tarefa" ADD CONSTRAINT "fk_tarefa_visita_origem_id" FOREIGN KEY ("prefeitura_id", "visita_origem_id") REFERENCES "visita" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "tarefa" ADD CONSTRAINT "fk_tarefa_atribuicao_id" FOREIGN KEY ("prefeitura_id", "atribuicao_id") REFERENCES "atribuicao" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "evento_tarefa" ADD CONSTRAINT "fk_evento_tarefa_autor_id" FOREIGN KEY ("prefeitura_id", "autor_id") REFERENCES "vinculo_usuario" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "evento_tarefa" ADD CONSTRAINT "fk_evento_tarefa_visita_executada_id" FOREIGN KEY ("prefeitura_id", "visita_executada_id") REFERENCES "visita" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "encaminhamento_ocorrencia" ADD CONSTRAINT "fk_encaminhamento_ocorrencia_unidade_destino_id" FOREIGN KEY ("prefeitura_id", "unidade_destino_id") REFERENCES "unidade_organizacional" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "evento_tratativa" ADD CONSTRAINT "fk_evento_tratativa_autor_id" FOREIGN KEY ("prefeitura_id", "autor_id") REFERENCES "vinculo_usuario" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "anexo" ADD CONSTRAINT "fk_anexo_autor_id" FOREIGN KEY ("prefeitura_id", "autor_id") REFERENCES "vinculo_usuario" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "anexo" ADD CONSTRAINT "fk_anexo_original_id" FOREIGN KEY ("prefeitura_id", "original_id") REFERENCES "anexo" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "politica_visibilidade" ADD CONSTRAINT "fk_politica_visibilidade_territorio_id" FOREIGN KEY ("prefeitura_id", "territorio_id") REFERENCES "unidade_territorial" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "politica_visibilidade" ADD CONSTRAINT "fk_politica_visibilidade_responsavel_id" FOREIGN KEY ("prefeitura_id", "responsavel_id") REFERENCES "vinculo_usuario" ("prefeitura_id", "id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "secretaria" ADD CONSTRAINT "fk_secretaria_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "unidade_organizacional" ADD CONSTRAINT "fk_unidade_organizacional_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "alocacao_usuario" ADD CONSTRAINT "fk_alocacao_usuario_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "prefeitura_modulo" ADD CONSTRAINT "fk_prefeitura_modulo_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "unidade_modulo" ADD CONSTRAINT "fk_unidade_modulo_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "versao_configuracao_municipal" ADD CONSTRAINT "fk_versao_configuracao_municipal_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "compartilhamento_autorizado" ADD CONSTRAINT "fk_compartilhamento_autorizado_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "vinculo_usuario" ADD CONSTRAINT "fk_vinculo_usuario_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "papel" ADD CONSTRAINT "fk_papel_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "concessao_papel" ADD CONSTRAINT "fk_concessao_papel_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "papel_permissao" ADD CONSTRAINT "fk_papel_permissao_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "unidade_territorial" ADD CONSTRAINT "fk_unidade_territorial_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "bairro" ADD CONSTRAINT "fk_bairro_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "quarteirao" ADD CONSTRAINT "fk_quarteirao_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "versao_unidade_territorial" ADD CONSTRAINT "fk_versao_unidade_territorial_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "relacao_unidade_territorial" ADD CONSTRAINT "fk_relacao_unidade_territorial_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "imovel" ADD CONSTRAINT "fk_imovel_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "versao_cadastro_imovel" ADD CONSTRAINT "fk_versao_cadastro_imovel_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "associacao_imovel_territorio" ADD CONSTRAINT "fk_associacao_imovel_territorio_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "modalidade_versao" ADD CONSTRAINT "fk_modalidade_versao_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "ciclo" ADD CONSTRAINT "fk_ciclo_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "planejamento" ADD CONSTRAINT "fk_planejamento_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "atribuicao" ADD CONSTRAINT "fk_atribuicao_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "item_planejamento" ADD CONSTRAINT "fk_item_planejamento_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "expediente" ADD CONSTRAINT "fk_expediente_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "visita" ADD CONSTRAINT "fk_visita_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "pendencia_campo" ADD CONSTRAINT "fk_pendencia_campo_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "observacao_deposito" ADD CONSTRAINT "fk_observacao_deposito_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "catalogo_acoes_controle" ADD CONSTRAINT "fk_catalogo_acoes_controle_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "registro_acao_controle" ADD CONSTRAINT "fk_registro_acao_controle_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "alvo_controle" ADD CONSTRAINT "fk_alvo_controle_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "produto_insumo" ADD CONSTRAINT "fk_produto_insumo_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "carga_produto" ADD CONSTRAINT "fk_carga_produto_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "aplicacao_produto" ADD CONSTRAINT "fk_aplicacao_produto_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "decisao_gerencial" ADD CONSTRAINT "fk_decisao_gerencial_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "ocorrencia" ADD CONSTRAINT "fk_ocorrencia_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "tarefa" ADD CONSTRAINT "fk_tarefa_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "evento_tarefa" ADD CONSTRAINT "fk_evento_tarefa_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "encaminhamento_ocorrencia" ADD CONSTRAINT "fk_encaminhamento_ocorrencia_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "evento_tratativa" ADD CONSTRAINT "fk_evento_tratativa_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "anexo" ADD CONSTRAINT "fk_anexo_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TABLE "politica_visibilidade" ADD CONSTRAINT "fk_politica_visibilidade_prefeitura_id" FOREIGN KEY ("prefeitura_id") REFERENCES "prefeitura" ("id") ON UPDATE RESTRICT ON DELETE RESTRICT; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE INDEX IF NOT EXISTS "gist_bairro_geometria" ON "bairro" USING GIST ("geometria");

CREATE INDEX IF NOT EXISTS "gist_quarteirao_geometria" ON "quarteirao" USING GIST ("geometria");

CREATE INDEX IF NOT EXISTS "gist_versao_unidade_territorial_geometria" ON "versao_unidade_territorial" USING GIST ("geometria");

CREATE INDEX IF NOT EXISTS "gist_visita_posicao" ON "visita" USING GIST ("posicao");

CREATE INDEX IF NOT EXISTS "gist_ocorrencia_geometria" ON "ocorrencia" USING GIST ("geometria");

ALTER TABLE "secretaria" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "secretaria" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_secretaria" ON "secretaria";

CREATE POLICY "tenant_scope_secretaria" ON "secretaria" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "unidade_organizacional" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "unidade_organizacional" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_unidade_organizacional" ON "unidade_organizacional";

CREATE POLICY "tenant_scope_unidade_organizacional" ON "unidade_organizacional" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "alocacao_usuario" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "alocacao_usuario" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_alocacao_usuario" ON "alocacao_usuario";

CREATE POLICY "tenant_scope_alocacao_usuario" ON "alocacao_usuario" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "prefeitura_modulo" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "prefeitura_modulo" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_prefeitura_modulo" ON "prefeitura_modulo";

CREATE POLICY "tenant_scope_prefeitura_modulo" ON "prefeitura_modulo" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "unidade_modulo" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "unidade_modulo" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_unidade_modulo" ON "unidade_modulo";

CREATE POLICY "tenant_scope_unidade_modulo" ON "unidade_modulo" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "versao_configuracao_municipal" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "versao_configuracao_municipal" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_versao_configuracao_municipal" ON "versao_configuracao_municipal";

CREATE POLICY "tenant_scope_versao_configuracao_municipal" ON "versao_configuracao_municipal" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "compartilhamento_autorizado" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "compartilhamento_autorizado" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_compartilhamento_autorizado" ON "compartilhamento_autorizado";

CREATE POLICY "tenant_scope_compartilhamento_autorizado" ON "compartilhamento_autorizado" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "vinculo_usuario" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "vinculo_usuario" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_vinculo_usuario" ON "vinculo_usuario";

CREATE POLICY "tenant_scope_vinculo_usuario" ON "vinculo_usuario" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "papel" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "papel" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_papel" ON "papel";

CREATE POLICY "tenant_scope_papel" ON "papel" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "concessao_papel" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "concessao_papel" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_concessao_papel" ON "concessao_papel";

CREATE POLICY "tenant_scope_concessao_papel" ON "concessao_papel" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "papel_permissao" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "papel_permissao" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_papel_permissao" ON "papel_permissao";

CREATE POLICY "tenant_scope_papel_permissao" ON "papel_permissao" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "unidade_territorial" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "unidade_territorial" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_unidade_territorial" ON "unidade_territorial";

CREATE POLICY "tenant_scope_unidade_territorial" ON "unidade_territorial" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "bairro" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "bairro" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_bairro" ON "bairro";

CREATE POLICY "tenant_scope_bairro" ON "bairro" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "quarteirao" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "quarteirao" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_quarteirao" ON "quarteirao";

CREATE POLICY "tenant_scope_quarteirao" ON "quarteirao" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "versao_unidade_territorial" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "versao_unidade_territorial" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_versao_unidade_territorial" ON "versao_unidade_territorial";

CREATE POLICY "tenant_scope_versao_unidade_territorial" ON "versao_unidade_territorial" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "relacao_unidade_territorial" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "relacao_unidade_territorial" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_relacao_unidade_territorial" ON "relacao_unidade_territorial";

CREATE POLICY "tenant_scope_relacao_unidade_territorial" ON "relacao_unidade_territorial" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "imovel" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "imovel" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_imovel" ON "imovel";

CREATE POLICY "tenant_scope_imovel" ON "imovel" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "versao_cadastro_imovel" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "versao_cadastro_imovel" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_versao_cadastro_imovel" ON "versao_cadastro_imovel";

CREATE POLICY "tenant_scope_versao_cadastro_imovel" ON "versao_cadastro_imovel" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "associacao_imovel_territorio" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "associacao_imovel_territorio" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_associacao_imovel_territorio" ON "associacao_imovel_territorio";

CREATE POLICY "tenant_scope_associacao_imovel_territorio" ON "associacao_imovel_territorio" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "modalidade_versao" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "modalidade_versao" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_modalidade_versao" ON "modalidade_versao";

CREATE POLICY "tenant_scope_modalidade_versao" ON "modalidade_versao" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "ciclo" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "ciclo" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_ciclo" ON "ciclo";

CREATE POLICY "tenant_scope_ciclo" ON "ciclo" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "planejamento" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "planejamento" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_planejamento" ON "planejamento";

CREATE POLICY "tenant_scope_planejamento" ON "planejamento" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "atribuicao" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "atribuicao" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_atribuicao" ON "atribuicao";

CREATE POLICY "tenant_scope_atribuicao" ON "atribuicao" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "item_planejamento" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "item_planejamento" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_item_planejamento" ON "item_planejamento";

CREATE POLICY "tenant_scope_item_planejamento" ON "item_planejamento" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "expediente" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "expediente" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_expediente" ON "expediente";

CREATE POLICY "tenant_scope_expediente" ON "expediente" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "visita" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "visita" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_visita" ON "visita";

CREATE POLICY "tenant_scope_visita" ON "visita" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "pendencia_campo" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "pendencia_campo" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_pendencia_campo" ON "pendencia_campo";

CREATE POLICY "tenant_scope_pendencia_campo" ON "pendencia_campo" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "observacao_deposito" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "observacao_deposito" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_observacao_deposito" ON "observacao_deposito";

CREATE POLICY "tenant_scope_observacao_deposito" ON "observacao_deposito" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "catalogo_acoes_controle" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "catalogo_acoes_controle" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_catalogo_acoes_controle" ON "catalogo_acoes_controle";

CREATE POLICY "tenant_scope_catalogo_acoes_controle" ON "catalogo_acoes_controle" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "registro_acao_controle" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "registro_acao_controle" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_registro_acao_controle" ON "registro_acao_controle";

CREATE POLICY "tenant_scope_registro_acao_controle" ON "registro_acao_controle" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "alvo_controle" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "alvo_controle" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_alvo_controle" ON "alvo_controle";

CREATE POLICY "tenant_scope_alvo_controle" ON "alvo_controle" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "produto_insumo" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "produto_insumo" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_produto_insumo" ON "produto_insumo";

CREATE POLICY "tenant_scope_produto_insumo" ON "produto_insumo" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "carga_produto" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "carga_produto" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_carga_produto" ON "carga_produto";

CREATE POLICY "tenant_scope_carga_produto" ON "carga_produto" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "aplicacao_produto" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "aplicacao_produto" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_aplicacao_produto" ON "aplicacao_produto";

CREATE POLICY "tenant_scope_aplicacao_produto" ON "aplicacao_produto" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "decisao_gerencial" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "decisao_gerencial" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_decisao_gerencial" ON "decisao_gerencial";

CREATE POLICY "tenant_scope_decisao_gerencial" ON "decisao_gerencial" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "ocorrencia" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "ocorrencia" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_ocorrencia" ON "ocorrencia";

CREATE POLICY "tenant_scope_ocorrencia" ON "ocorrencia" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "tarefa" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "tarefa" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_tarefa" ON "tarefa";

CREATE POLICY "tenant_scope_tarefa" ON "tarefa" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "evento_tarefa" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "evento_tarefa" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_evento_tarefa" ON "evento_tarefa";

CREATE POLICY "tenant_scope_evento_tarefa" ON "evento_tarefa" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "encaminhamento_ocorrencia" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "encaminhamento_ocorrencia" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_encaminhamento_ocorrencia" ON "encaminhamento_ocorrencia";

CREATE POLICY "tenant_scope_encaminhamento_ocorrencia" ON "encaminhamento_ocorrencia" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "evento_tratativa" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "evento_tratativa" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_evento_tratativa" ON "evento_tratativa";

CREATE POLICY "tenant_scope_evento_tratativa" ON "evento_tratativa" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "anexo" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "anexo" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_anexo" ON "anexo";

CREATE POLICY "tenant_scope_anexo" ON "anexo" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

ALTER TABLE "politica_visibilidade" ENABLE ROW LEVEL SECURITY;

ALTER TABLE "politica_visibilidade" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "tenant_scope_politica_visibilidade" ON "politica_visibilidade";

CREATE POLICY "tenant_scope_politica_visibilidade" ON "politica_visibilidade" USING (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid) WITH CHECK (prefeitura_id = nullif(current_setting('app.current_prefeitura_id', true), '')::uuid);

CREATE OR REPLACE FUNCTION impedir_ciclo_unidade_organizacional() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.unidade_pai_id IS NULL THEN RETURN NEW; END IF; IF NEW.unidade_pai_id = NEW.id THEN RAISE EXCEPTION 'Ciclo na hierarquia de unidade organizacional' USING ERRCODE = '23514'; END IF; IF EXISTS (WITH RECURSIVE ancestrais(id, unidade_pai_id) AS (SELECT id, unidade_pai_id FROM unidade_organizacional WHERE id = NEW.unidade_pai_id AND prefeitura_id = NEW.prefeitura_id UNION SELECT u.id, u.unidade_pai_id FROM unidade_organizacional u JOIN ancestrais a ON u.id = a.unidade_pai_id AND u.prefeitura_id = NEW.prefeitura_id) SELECT 1 FROM ancestrais WHERE id = NEW.id) THEN RAISE EXCEPTION 'Ciclo na hierarquia de unidade organizacional' USING ERRCODE = '23514'; END IF; RETURN NEW; END $$;

DROP TRIGGER IF EXISTS trg_impedir_ciclo_unidade_organizacional ON unidade_organizacional;

CREATE TRIGGER trg_impedir_ciclo_unidade_organizacional BEFORE INSERT OR UPDATE OF unidade_pai_id ON unidade_organizacional FOR EACH ROW EXECUTE FUNCTION impedir_ciclo_unidade_organizacional();

CREATE OR REPLACE FUNCTION impedir_ciclo_retorno_visita() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.retorno_de_visita_id IS NULL THEN RETURN NEW; END IF; IF NEW.retorno_de_visita_id = NEW.id THEN RAISE EXCEPTION 'Ciclo na cadeia de retorno de visita' USING ERRCODE = '23514'; END IF; IF EXISTS (WITH RECURSIVE cadeia(id, retorno_de_visita_id) AS (SELECT id, retorno_de_visita_id FROM visita WHERE id = NEW.retorno_de_visita_id AND prefeitura_id = NEW.prefeitura_id UNION SELECT v.id, v.retorno_de_visita_id FROM visita v JOIN cadeia c ON v.id = c.retorno_de_visita_id AND v.prefeitura_id = NEW.prefeitura_id WHERE v.retorno_de_visita_id IS NOT NULL) SELECT 1 FROM cadeia WHERE id = NEW.id) THEN RAISE EXCEPTION 'Ciclo na cadeia de retorno de visita' USING ERRCODE = '23514'; END IF; RETURN NEW; END $$;

DROP TRIGGER IF EXISTS trg_impedir_ciclo_retorno_visita ON visita;

CREATE TRIGGER trg_impedir_ciclo_retorno_visita BEFORE INSERT OR UPDATE OF retorno_de_visita_id ON visita FOR EACH ROW EXECUTE FUNCTION impedir_ciclo_retorno_visita();
