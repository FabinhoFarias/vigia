import crypto from "node:crypto";
import type { InMemoryMockDatabase } from "../create-mock-database";
import type { WorkflowRepository } from "../../../backend/application/ports/outbound/workflow-repository";

type MemoryRow = Record<string, unknown> & { id: string };
export interface WorkflowMemoryStoreSeed {
  cycleActions?: MemoryRow[];
  stockMovements?: MemoryRow[];
  sanitation?: MemoryRow[];
}

function makeRow(prefix: string, values: Record<string, unknown>): MemoryRow {
  return { ...values, id: `${prefix}-${crypto.randomUUID()}` };
}

/** Store de fluxo com estado isolado por composição da API. */
export class InMemoryWorkflowOperationsStore implements WorkflowRepository {
  private readonly cycleActionRows: MemoryRow[];
  private readonly stockMovementRows: MemoryRow[];
  private readonly sanitationRecordRows: MemoryRow[];

  constructor(
    private readonly database: InMemoryMockDatabase,
    seed: WorkflowMemoryStoreSeed = {},
  ) {
    this.cycleActionRows = structuredClone(seed.cycleActions ?? []);
    this.stockMovementRows = structuredClone(seed.stockMovements ?? []);
    this.sanitationRecordRows = structuredClone(
      (seed.sanitation ?? database.sanitation) as MemoryRow[],
    );
  }

  findCycle(cycleId: string, municipalityId: string) {
    return (
      this.database.api.ciclos.find(
        (item) => item.id === cycleId && item.municipalityId === municipalityId,
      ) ?? null
    );
  }
  createCycle(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ) {
    const cycle = {
      ...values,
      id: `${municipalityId}-ciclo-${crypto.randomUUID()}`,
      municipalityId,
      status: "PLANEJADO",
      criadoPor: actorId,
      criadoEm: new Date().toISOString(),
      origem: "MOCK",
    };
    this.database.relational.insert("ciclo", municipalityId, {
      id: cycle.id,
      prefeitura_id: municipalityId,
      periodo_inicio: String(values.inicio),
      periodo_fim: String(values.fim),
      status: cycle.status,
    });
    this.database.api.ciclos.push(
      cycle as unknown as (typeof this.database.api.ciclos)[number],
    );
    return cycle;
  }
  updateCycle(
    cycleId: string,
    values: Record<string, unknown>,
    municipalityId: string,
  ) {
    const cycle = this.findCycle(cycleId, municipalityId);
    if (!cycle || cycle.status === "ENCERRADO") return null;
    this.database.relational.update("ciclo", cycleId, municipalityId, {
      periodo_inicio: String(values.inicio ?? cycle.inicio),
      periodo_fim: String(values.fim ?? cycle.fim),
    });
    Object.assign(cycle, values, { atualizadoEm: new Date().toISOString() });
    return cycle;
  }
  publishCycle(cycleId: string, municipalityId: string) {
    const cycle = this.findCycle(cycleId, municipalityId);
    if (!cycle || cycle.status === "ENCERRADO") return null;
    cycle.status = "ATIVO";
    Object.assign(cycle, { publicadoEm: new Date().toISOString() });
    this.database.relational.update("ciclo", cycleId, municipalityId, {
      status: cycle.status,
    });
    return cycle;
  }
  addCycleAction(
    cycleId: string,
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ) {
    const row = makeRow("acao-ciclo", {
      ...values,
      cycleId,
      municipalityId,
      criadoPor: actorId,
      criadoEm: new Date().toISOString(),
      origem: "MOCK",
    });
    this.cycleActionRows.push(row);
    return row;
  }
  cycleActions(cycleId: string, municipalityId: string) {
    return this.cycleActionRows.filter(
      (item) =>
        item.cycleId === cycleId && item.municipalityId === municipalityId,
    );
  }
  receiveSample(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
  ) {
    const sample = this.database.api.amostras.find(
      (item) => item.id === sampleId && item.municipalityId === municipalityId,
    );
    if (!sample || sample.status === "ANALISADA") return null;
    Object.assign(sample, {
      ...values,
      status: "RECEBIDA",
      recebidaEm: new Date().toISOString(),
      recebidaPor: actorId,
    });
    return sample;
  }
  startSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
  ) {
    const sample = this.database.api.amostras.find(
      (item) => item.id === sampleId && item.municipalityId === municipalityId,
    );
    if (!sample || sample.status !== "RECEBIDA") return null;
    Object.assign(sample, {
      status: "EM_ANALISE",
      analiseIniciadaEm: new Date().toISOString(),
      analistaId: actorId,
    });
    return sample;
  }
  completeSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
  ) {
    const sample = this.database.api.amostras.find(
      (item) => item.id === sampleId && item.municipalityId === municipalityId,
    );
    if (!sample || !["RECEBIDA", "EM_ANALISE"].includes(sample.status))
      return null;
    Object.assign(sample, {
      ...values,
      status: "ANALISADA",
      analisadaEm: new Date().toISOString(),
      analistaId: actorId,
    });
    return sample;
  }
  recordStockMovement(
    product: Record<string, unknown>,
    input: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ) {
    const quantity = Number(input.quantidade);
    const priorBalance = Number(product.saldo ?? 0);
    const nextBalance =
      input.tipo === "ENTRADA"
        ? priorBalance + quantity
        : input.tipo === "SAIDA"
          ? priorBalance - quantity
          : quantity;
    if (!Number.isFinite(nextBalance) || nextBalance < 0) return null;
    const row = makeRow("mov-estoque", {
      produtoId: product.id,
      produtoNome: product.nome,
      tipo: input.tipo,
      quantidade:
        input.tipo === "AJUSTE" ? nextBalance - priorBalance : quantity,
      saldoAnterior: priorBalance,
      saldoAtual: nextBalance,
      unidade: product.unidade,
      observacao: input.observacao ?? "",
      data: input.data ?? new Date().toISOString().slice(0, 10),
      municipalityId,
      secretariaId: product.secretariaId,
      unidadeId: product.unidadeId,
      criadoPor: actorId,
      criadoEm: new Date().toISOString(),
      origem: "MOCK",
    });
    Object.assign(product, { saldo: nextBalance });
    this.stockMovementRows.push(row);
    return row;
  }
  stockMovements(municipalityId: string) {
    return this.stockMovementRows.filter(
      (item) => item.municipalityId === municipalityId,
    );
  }
  createSanitationOccurrence(
    values: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
    territory: Record<string, unknown>,
  ) {
    const row = makeRow("san", {
      ...values,
      municipioId: municipalityId,
      municipalityId,
      bairro: territory.nome,
      secretariaId: territory.secretariaId,
      unidadeId: territory.unidadeId,
      status: "ABERTO",
      criadoPor: actorId,
      criadoEm: new Date().toISOString(),
      historico: [
        { status: "ABERTO", em: new Date().toISOString(), por: actorId },
      ],
      origem: "MOCK",
    });
    this.sanitationRecordRows.push(row);
    return row;
  }
  sanitationRows(municipalityId: string) {
    return this.sanitationRecordRows.filter(
      (item) => item.municipalityId === municipalityId,
    );
  }
  updateSanitationStatus(
    occurrenceId: string,
    municipalityId: string,
    status: string,
    actorId: string,
    observation?: string,
  ) {
    const occurrence = this.sanitationRecordRows.find(
      (item) =>
        item.id === occurrenceId && item.municipalityId === municipalityId,
    );
    if (!occurrence) return null;
    const previous = Array.isArray(occurrence.historico)
      ? occurrence.historico
      : [];
    Object.assign(occurrence, {
      status,
      ...(observation ? { observacoes: observation } : {}),
      atualizadoEm: new Date().toISOString(),
      historico: [
        ...previous,
        {
          status,
          em: new Date().toISOString(),
          por: actorId,
          observacao: observation,
        },
      ],
    });
    return occurrence;
  }
}
