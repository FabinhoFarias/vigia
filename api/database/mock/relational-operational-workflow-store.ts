import crypto from "node:crypto";
import type { InMemoryMockDatabase } from "./create-mock-database";
import type { OperationalRecord } from "../../core/domain/operational-record";
import { PersistenceConstraintError } from "./relational-memory-database";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };
export interface OperationalMockSeed {
  cycleActions?: OperationalRecord[];
  stockMovements?: OperationalRecord[];
  sanitation?: OperationalRecord[];
}
const now = () => new Date().toISOString();
const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
};
const publicRow = (row: Row): OperationalRecord => ({
  ...row,
  municipalityId: row.prefeitura_id,
});

/** Adapter de workflow inteiramente apoiado em tabelas relacionais mockadas. */
export class RelationalOperationalWorkflowStore {
  constructor(
    private readonly database: InMemoryMockDatabase,
    seed: OperationalMockSeed = {},
  ) {
    const db = database.relational;
    for (const action of seed.cycleActions ?? []) {
      if (
        !db.findById<Row>(
          "acao_ciclo",
          action.id,
          String(action.municipalityId),
        )
      ) {
        const cycle = db.findById<Row>(
          "ciclo",
          String(action.cycleId),
          String(action.municipalityId),
        );
        const actorId = String(
          action.actorId ?? action.createdById ?? action.criadoPor ?? "",
        );
        const actor = actorId
          ? this.actorLink(actorId, String(action.municipalityId))
          : null;
        if (!cycle || !actor)
          throw new PersistenceConstraintError(
            "A ação inicial exige ciclo e autor válidos na mesma prefeitura.",
            "PERSISTENCE_FK_CONFLICT",
            409,
          );
        db.insert("acao_ciclo", String(action.municipalityId), {
          ...action,
          id: action.id,
          prefeitura_id: String(action.municipalityId),
          ciclo_id: cycle.id,
          autor_id: actor.id,
        });
      }
    }
    for (const movement of seed.stockMovements ?? []) {
      if (
        !db.findById<Row>(
          "movimentacao_estoque",
          movement.id,
          String(movement.municipalityId),
        )
      ) {
        const product = db.findById<Row>(
          "produto_insumo",
          String(movement.produtoId),
          String(movement.municipalityId),
        );
        const actorId = String(
          movement.actorId ?? movement.createdById ?? movement.criadoPor ?? "",
        );
        const actor = actorId
          ? this.actorLink(actorId, String(movement.municipalityId))
          : null;
        if (!product || !actor)
          throw new PersistenceConstraintError(
            "A movimentação inicial exige produto e autor válidos na mesma prefeitura.",
            "PERSISTENCE_FK_CONFLICT",
            409,
          );
        db.insert("movimentacao_estoque", String(movement.municipalityId), {
          ...movement,
          id: movement.id,
          prefeitura_id: String(movement.municipalityId),
          produto_id: product.id,
          autor_id: actor.id,
        });
      }
    }
  }
  private db() {
    return this.database.relational;
  }
  private row(
    table: "ciclo" | "amostra" | "produto_insumo",
    id: string,
    municipalityId: string,
  ) {
    return this.db().findById<Row>(table, id, municipalityId);
  }
  private actorLink(actorId: string, municipalityId: string) {
    const links = this.db().findMany<Row>("vinculo_usuario", municipalityId, {
      usuario_id: actorId,
    });
    if (links.length > 1)
      throw new PersistenceConstraintError(
        "O usuário possui mais de um vínculo municipal e o vínculo da operação é ambíguo.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    return links[0] ?? null;
  }

  findCycle(cycleId: string, municipalityId: string) {
    const row = this.row("ciclo", cycleId, municipalityId);
    return row
      ? {
          id: row.id,
          municipalityId,
          nome: String(row.nome ?? ""),
          inicio: String(row.periodo_inicio),
          fim: String(row.periodo_fim),
          atividades: Array.isArray(row.atividades)
            ? (row.atividades as string[])
            : [],
          status: String(row.status ?? "PLANEJADO"),
        }
      : null;
  }
  createCycle(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ) {
    const id = `${municipalityId}-ciclo-${crypto.randomUUID()}`;
    const row = this.db().insert("ciclo", municipalityId, {
      id,
      prefeitura_id: municipalityId,
      periodo_inicio: String(values.inicio),
      periodo_fim: String(values.fim),
      nome: values.nome,
      atividades: values.modalidades ?? [],
      observacao: values.observacao ?? "",
      status: "PLANEJADO",
      criadoPor: actorId,
      criadoEm: now(),
      origem: "MOCK",
    });
    return {
      ...values,
      id,
      municipalityId,
      inicio: row.periodo_inicio,
      fim: row.periodo_fim,
      status: row.status,
      criadoPor: actorId,
      criadoEm: row.criadoEm,
      origem: "MOCK",
    };
  }
  updateCycle(
    cycleId: string,
    values: Record<string, unknown>,
    municipalityId: string,
  ) {
    const current = this.row("ciclo", cycleId, municipalityId);
    if (!current)
      throw new PersistenceConstraintError(
        "O ciclo não foi encontrado nesta prefeitura.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    if (current.status === "ENCERRADO")
      throw new PersistenceConstraintError(
        "Ciclos encerrados não podem ser alterados.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    const row = this.db().update("ciclo", cycleId, municipalityId, {
      ...(values.inicio ? { periodo_inicio: values.inicio } : {}),
      ...(values.fim ? { periodo_fim: values.fim } : {}),
      ...(values.nome ? { nome: values.nome } : {}),
      ...(values.modalidades ? { atividades: values.modalidades } : {}),
      atualizadoEm: now(),
    });
    return {
      ...row,
      municipalityId,
      inicio: row.periodo_inicio,
      fim: row.periodo_fim,
    };
  }
  publishCycle(cycleId: string, municipalityId: string) {
    const current = this.row("ciclo", cycleId, municipalityId);
    if (!current)
      throw new PersistenceConstraintError(
        "O ciclo não foi encontrado nesta prefeitura.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    if (current.status === "ENCERRADO")
      throw new PersistenceConstraintError(
        "Ciclos encerrados não podem ser publicados.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    const row = this.db().update("ciclo", cycleId, municipalityId, {
      status: "ATIVO",
      publicadoEm: now(),
    });
    return {
      ...row,
      municipalityId,
      inicio: row.periodo_inicio,
      fim: row.periodo_fim,
    };
  }
  addCycleAction(
    cycleId: string,
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ): OperationalRecord {
    const actor = this.actorLink(actorId, municipalityId);
    if (!actor || !this.row("ciclo", cycleId, municipalityId))
      throw new PersistenceConstraintError(
        "Ciclo ou usuário não encontrado nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    const id = `acao-ciclo-${crypto.randomUUID()}`;
    const row = this.db().insert("acao_ciclo", municipalityId, {
      ...values,
      id,
      prefeitura_id: municipalityId,
      ciclo_id: cycleId,
      autor_id: actor.id,
      cycleId,
      criadoPor: actorId,
      criadoEm: now(),
      origem: "MOCK",
    });
    return publicRow(row);
  }
  cycleActions(cycleId: string, municipalityId: string) {
    return this.db()
      .findMany<Row>("acao_ciclo", municipalityId, { ciclo_id: cycleId })
      .map(publicRow);
  }

  createExternalSample(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
    clientId: string | undefined,
    operationUuid: string,
  ) {
    const fingerprint = crypto
      .createHash("sha256")
      .update(stableJson(values))
      .digest("hex");
    const previous = this.db().findMany<Row>("amostra", municipalityId, {
      operation_uuid: operationUuid,
    })[0];
    if (previous) {
      return {
        outcome:
          previous.operation_fingerprint === fingerprint
            ? ("replayed" as const)
            : ("conflict" as const),
        sample: publicRow(previous),
      };
    }
    const visitId = values.visitaId ? String(values.visitaId) : undefined;
    const visit = visitId
      ? this.db().findById<Row>("visita", visitId, municipalityId)
      : null;
    if (visitId && !visit) {
      throw new PersistenceConstraintError(
        "A visita de origem não está disponível nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    }
    const propertyId = values.imovelId ? String(values.imovelId) : undefined;
    const property = propertyId
      ? this.db().findById<Row>("imovel", propertyId, municipalityId)
      : null;
    if (propertyId && !property) {
      throw new PersistenceConstraintError(
        "O imóvel informado não está disponível nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    }
    if (visit && property && String(visit.imovel_id) !== String(property.id)) {
      throw new PersistenceConstraintError(
        "A visita e o imóvel informados não correspondem.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    }
    const actor = this.actorLink(actorId, municipalityId);
    if (!actor) {
      throw new PersistenceConstraintError(
        "A integração não possui vínculo de auditoria ativo nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    }
    const sampleId = `amostra-externa:${municipalityId}:${operationUuid}`;
    const occurredAt = String(values.coletadaEm ?? now());
    return this.db().executeSync(() => {
      const sample = this.db().insert("amostra", municipalityId, {
        id: sampleId,
        prefeitura_id: municipalityId,
        visita_id: visit?.id ?? null,
        imovel_id: property?.id ?? visit?.imovel_id ?? null,
        recipiente_id: null,
        observacao_id: null,
        expediente_id: null,
        coletor_id: actor.id,
        secretaria_id: actor.secretaria_id ?? actor.secretariaId ?? null,
        unidade_responsavel_id:
          actor.unidade_id ??
          actor.unidadeId ??
          actor.unidade_responsavel_id ??
          null,
        codigo: String(values.codigo),
        status: "COLETADA",
        estado: "COLETADA",
        coletada_em: occurredAt,
        origem_externa: !visit,
        origem_sistema: String(values.origemSistema ?? "PARCEIRO_LABORATORIO"),
        origem_cliente_id: clientId ?? null,
        operation_uuid: operationUuid,
        operation_fingerprint: fingerprint,
        observacao: String(values.observacao ?? ""),
      });
      this.db().insert("movimento_amostra", municipalityId, {
        id: `movimento-amostra:${sampleId}:coleta`,
        prefeitura_id: municipalityId,
        amostra_id: sampleId,
        estado: "COLETADA",
        ocorrido_em: occurredAt,
        responsavel_id: actor.id,
        expediente_id: null,
        motivo: "Amostra avulsa recebida pela API do laboratório.",
      });
      return {
        outcome: "created" as const,
        sample: this.sampleProjection(sample, municipalityId),
      };
    });
  }

  samples(municipalityId: string) {
    return this.db()
      .findMany<Row>("amostra", municipalityId)
      .map((row) => this.sampleProjection(row, municipalityId));
  }

  receiveSample(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
  ) {
    const sample = this.row("amostra", sampleId, municipalityId);
    if (!sample)
      throw new PersistenceConstraintError(
        "A amostra não foi encontrada nesta prefeitura.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    if (sample.status === "ANALISADA" || sample.estado === "ANALISADA")
      throw new PersistenceConstraintError(
        "A amostra analisada não pode ser recebida novamente.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    const actor = this.actorLink(actorId, municipalityId);
    if (!actor)
      throw new PersistenceConstraintError(
        "O usuário não está vinculado a esta prefeitura.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    return this.db().executeSync(() => {
      const receivedAt = String(values.recebidaEm ?? now());
      const updated = this.db().update("amostra", sampleId, municipalityId, {
        status: "RECEBIDA",
        estado: "RECEBIDA",
        recebidaEm: receivedAt,
        recebidaPor: actorId,
        observacaoRecebimento: values.observacao ?? "",
      });
      const movementId = `movimento-amostra-${crypto.randomUUID()}`;
      this.db().insert("movimento_amostra", municipalityId, {
        id: movementId,
        prefeitura_id: municipalityId,
        amostra_id: sampleId,
        estado: "RECEBIDA",
        ocorrido_em: receivedAt,
        responsavel_id: actor.id,
        expediente_id: sample.expediente_id,
        motivo: values.observacao ?? "Amostra recebida pelo laboratório.",
      });
      return this.sampleProjection(updated, municipalityId);
    });
  }
  startSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
  ) {
    const sample = this.row("amostra", sampleId, municipalityId);
    if (!sample)
      throw new PersistenceConstraintError(
        "A amostra não foi encontrada nesta prefeitura.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    if ((sample.status ?? sample.estado) !== "RECEBIDA")
      throw new PersistenceConstraintError(
        "Somente amostras recebidas podem iniciar análise.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    const actor = this.actorLink(actorId, municipalityId);
    if (!actor)
      throw new PersistenceConstraintError(
        "O usuário não está vinculado a esta prefeitura.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    return this.db().executeSync(() => {
      const at = now();
      const updated = this.db().update("amostra", sampleId, municipalityId, {
        status: "EM_ANALISE",
        estado: "EM_ANALISE",
        analiseIniciadaEm: at,
        analistaId: actorId,
      });
      this.db().insert("movimento_amostra", municipalityId, {
        id: `movimento-amostra-${crypto.randomUUID()}`,
        prefeitura_id: municipalityId,
        amostra_id: sampleId,
        estado: "EM_ANALISE",
        ocorrido_em: at,
        responsavel_id: actor.id,
        expediente_id: sample.expediente_id,
        motivo: "Análise laboratorial iniciada.",
      });
      return this.sampleProjection(updated, municipalityId);
    });
  }
  completeSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
  ) {
    const sample = this.row("amostra", sampleId, municipalityId);
    if (!sample)
      throw new PersistenceConstraintError(
        "A amostra não foi encontrada nesta prefeitura.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    if (
      !["RECEBIDA", "EM_ANALISE", "ANALISADA"].includes(
        String(sample.status ?? sample.estado),
      )
    )
      throw new PersistenceConstraintError(
        "A amostra não está em um estado que permita registrar análise.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    const actor = this.actorLink(actorId, municipalityId);
    if (!actor)
      throw new PersistenceConstraintError(
        "O usuário não está vinculado a esta prefeitura.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    return this.db().executeSync(() => {
      const previous = this.db()
        .findMany<Row>("resultado_analise", municipalityId, {
          amostra_id: sampleId,
        })
        .sort((a, b) => Number(b.versao) - Number(a.versao))[0];
      const resultId = `resultado-${crypto.randomUUID()}`;
      const at = now();
      this.db().insert("resultado_analise", municipalityId, {
        id: resultId,
        prefeitura_id: municipalityId,
        amostra_id: sampleId,
        versao: Number(previous?.versao ?? 0) + 1,
        metodo: values.metodo ?? "ANÁLISE ENTOMOLÓGICA",
        conclusao: values.resultado,
        observacao: values.observacaoResultado ?? values.observacao ?? "",
        responsavel_id: actor.id,
        substitui_resultado_id: previous?.id ?? null,
        ocorrido_em: at,
      });
      const counts = Array.isArray(values.contagensEspecime)
        ? (values.contagensEspecime as Array<Record<string, unknown>>)
        : [];
      for (const [index, count] of counts.entries())
        this.db().insert("contagem_especime", municipalityId, {
          id: `contagem-especime-${resultId}-${index + 1}`,
          prefeitura_id: municipalityId,
          resultado_id: resultId,
          especie: count.especie ?? "NÃO_IDENTIFICADA",
          quantidade: Number(count.quantidade ?? 0),
        });
      const updated = this.db().update("amostra", sampleId, municipalityId, {
        status: "ANALISADA",
        estado: "ANALISADA",
        analisadaEm: at,
        analistaId: actorId,
        resultado: values.resultado,
        resultadoId: resultId,
        resultadoVersao: Number(previous?.versao ?? 0) + 1,
        observacaoResultado:
          values.observacaoResultado ?? values.observacao ?? "",
      });
      this.db().insert("movimento_amostra", municipalityId, {
        id: `movimento-amostra-${crypto.randomUUID()}`,
        prefeitura_id: municipalityId,
        amostra_id: sampleId,
        estado: "ANALISADA",
        ocorrido_em: at,
        responsavel_id: actor.id,
        expediente_id: sample.expediente_id,
        motivo: "Resultado laboratorial registrado.",
      });
      return this.sampleProjection(updated, municipalityId);
    });
  }
  private sampleProjection(row: Row, municipalityId: string) {
    const result = this.db()
      .findMany<Row>("resultado_analise", municipalityId, {
        amostra_id: row.id,
      })
      .sort((a, b) => Number(b.versao) - Number(a.versao))[0];
    return {
      ...row,
      municipalityId,
      imovelId:
        row.imovelId ??
        this.db().findById<Row>("visita", String(row.visita_id), municipalityId)
          ?.imovelId ??
        this.db().findById<Row>("visita", String(row.visita_id), municipalityId)
          ?.imovel_id,
      status: row.status ?? row.estado,
      resultado: result?.conclusao ?? row.resultado ?? null,
      resultadoDetalhe: result ? publicRow(result) : null,
    };
  }

  recordStockMovement(
    product: Record<string, unknown>,
    input: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ): OperationalRecord | null {
    const stored = this.row(
      "produto_insumo",
      String(product.id),
      municipalityId,
    );
    const actor = this.actorLink(actorId, municipalityId);
    if (!stored)
      throw new PersistenceConstraintError(
        "O produto não foi encontrado nesta prefeitura.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    if (!actor)
      throw new PersistenceConstraintError(
        "O usuário não está vinculado a esta prefeitura.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    const quantity = Number(input.quantidade);
    if (!Number.isFinite(quantity) || quantity < 0)
      throw new PersistenceConstraintError(
        "A quantidade da movimentação deve ser válida e não negativa.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    const prior = Number(stored.saldo ?? 0);
    const next =
      input.tipo === "ENTRADA"
        ? prior + quantity
        : input.tipo === "SAIDA"
          ? prior - quantity
          : quantity;
    if (next < 0)
      throw new PersistenceConstraintError(
        "O saldo do produto não pode ficar negativo.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    return this.db().executeSync(() => {
      const movementId = `mov-estoque-${crypto.randomUUID()}`;
      const row = this.db().insert("movimentacao_estoque", municipalityId, {
        id: movementId,
        prefeitura_id: municipalityId,
        produto_id: stored.id,
        autor_id: actor.id,
        tipo: input.tipo,
        quantidade: input.tipo === "AJUSTE" ? next - prior : quantity,
        saldoAnterior: prior,
        saldoAtual: next,
        unidade: stored.unidade,
        observacao: input.observacao ?? "",
        data: input.data ?? now().slice(0, 10),
        municipalityId,
        secretariaId: stored.secretaria_id,
        unidadeId: stored.unidade_responsavel_id,
        criadoPor: actorId,
        criadoEm: now(),
        origem: "MOCK",
      });
      this.db().update("produto_insumo", stored.id, municipalityId, {
        saldo: next,
      });
      return publicRow(row);
    });
  }
  stockMovements(municipalityId: string) {
    return this.db()
      .findMany<Row>("movimentacao_estoque", municipalityId)
      .map(publicRow);
  }
  createSanitationOccurrence(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
    territory: Record<string, unknown>,
  ): OperationalRecord {
    if (territory.municipalityId !== municipalityId)
      throw new PersistenceConstraintError(
        "O território não pertence à prefeitura da operação.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    const actor = this.actorLink(actorId, municipalityId);
    const unit = this.db()
      .findMany<Row>("unidade_organizacional", municipalityId)
      .find(
        (item) =>
          Boolean(territory.unidadeId || territory.secretariaId) &&
          (!territory.unidadeId || item.id === territory.unidadeId) &&
          (!territory.secretariaId ||
            item.secretaria_id === territory.secretariaId),
      );
    if (!actor || !unit)
      throw new PersistenceConstraintError(
        "Unidade ou usuário não encontrado nesta prefeitura.",
        "PERSISTENCE_FK_CONFLICT",
        409,
      );
    const at = now();
    const id = `san-${crypto.randomUUID()}`;
    const row = this.db().insert("ocorrencia", municipalityId, {
      id,
      prefeitura_id: municipalityId,
      unidade_responsavel_id: unit.id,
      autor_id: actor.id,
      tipo: values.tipo,
      endereco: values.endereco ?? values.local ?? "",
      bairro: territory.nome,
      territorio_id: territory.id,
      secretariaId: territory.secretariaId ?? unit.secretaria_id,
      unidadeId: unit.id,
      responsavel: values.responsavel ?? "",
      prazo: values.prazo ?? values.dataFim ?? "",
      status_atual: "ABERTO",
      status: "ABERTO",
      observacoes: values.observacoes ?? values.descricao ?? "",
      agravos: values.agravos ?? [],
      criadoPor: actorId,
      criadoEm: at,
      origem_registro: "SANEAMENTO",
      historico: [{ status: "ABERTO", em: at, por: actorId }],
    });
    return publicRow(row);
  }
  sanitationRows(municipalityId: string) {
    return this.db()
      .findMany<Row>("ocorrencia", municipalityId)
      .filter((item) => item.origem_registro === "SANEAMENTO")
      .map((row) => {
        const events = this.db().findMany<Row>(
          "evento_tratativa",
          municipalityId,
          { ocorrencia_id: row.id },
        );
        return publicRow({
          ...row,
          status: row.status_atual,
          historico: Array.isArray(row.historico)
            ? row.historico
            : events.map((event) => ({
                status: event.status,
                em: event.ocorrido_em,
                por: event.autor_id,
                observacao: event.observacao,
              })),
        });
      });
  }
  updateSanitationStatus(
    occurrenceId: string,
    municipalityId: string,
    status: string,
    actorId: string,
    observation?: string,
  ) {
    const current = this.db().findById<Row>(
      "ocorrencia",
      occurrenceId,
      municipalityId,
    );
    const actor = this.actorLink(actorId, municipalityId);
    if (!current)
      throw new PersistenceConstraintError(
        "A ocorrência não foi encontrada nesta prefeitura.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    if (current.origem_registro !== "SANEAMENTO")
      throw new PersistenceConstraintError(
        "A ocorrência não pertence ao fluxo de saneamento.",
        "PERSISTENCE_CHECK_CONFLICT",
        409,
      );
    if (!actor)
      throw new PersistenceConstraintError(
        "O usuário não está vinculado a esta prefeitura.",
        "PERSISTENCE_TENANT_MISMATCH",
        409,
      );
    return this.db().executeSync(() => {
      const at = now();
      const historic = Array.isArray(current.historico)
        ? current.historico
        : [];
      const updated = this.db().update(
        "ocorrencia",
        occurrenceId,
        municipalityId,
        {
          status_atual: status,
          status,
          ...(observation ? { observacoes: observation } : {}),
          atualizadoEm: at,
          historico: [
            ...historic,
            { status, em: at, por: actorId, observacao: observation },
          ],
        },
      );
      this.db().insert("evento_tratativa", municipalityId, {
        id: `evento-tratativa-${crypto.randomUUID()}`,
        prefeitura_id: municipalityId,
        ocorrencia_id: occurrenceId,
        autor_id: actor.id,
        status,
        ocorrido_em: at,
        observacao: observation ?? "",
      });
      return publicRow(updated);
    });
  }
}
