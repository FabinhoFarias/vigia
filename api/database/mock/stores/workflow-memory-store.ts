import crypto from "node:crypto";
import { mockApiData } from "..";
import { mockRecifeSanitation, mockSanitation } from "../data/sanitation";

type MemoryRow = Record<string, unknown> & { id: string };

const cycleActions: MemoryRow[] = [];
const stockMovements: MemoryRow[] = [];
const sanitationRows: MemoryRow[] = [
  ...mockSanitation,
  ...mockRecifeSanitation,
].map((row) => ({ ...row }));

function makeRow(prefix: string, values: Record<string, unknown>): MemoryRow {
  return { ...values, id: `${prefix}-${crypto.randomUUID()}` };
}

export const workflowMemoryStore = {
  findCycle(cycleId: string, municipalityId: string) {
    return (
      mockApiData.ciclos.find(
        (item) => item.id === cycleId && item.municipalityId === municipalityId,
      ) ?? null
    );
  },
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
    mockApiData.ciclos.push(
      cycle as unknown as (typeof mockApiData.ciclos)[number],
    );
    return cycle;
  },
  updateCycle(
    cycleId: string,
    values: Record<string, unknown>,
    municipalityId: string,
  ) {
    const cycle = mockApiData.ciclos.find(
      (item) => item.id === cycleId && item.municipalityId === municipalityId,
    );
    if (!cycle || cycle.status === "ENCERRADO") return null;
    Object.assign(cycle, values, { atualizadoEm: new Date().toISOString() });
    return cycle;
  },
  publishCycle(cycleId: string, municipalityId: string) {
    const cycle = mockApiData.ciclos.find(
      (item) => item.id === cycleId && item.municipalityId === municipalityId,
    );
    if (!cycle || cycle.status === "ENCERRADO") return null;
    cycle.status = "ATIVO";
    Object.assign(cycle, { publicadoEm: new Date().toISOString() });
    return cycle;
  },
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
    cycleActions.push(row);
    return row;
  },
  cycleActions(cycleId: string, municipalityId: string) {
    return cycleActions.filter(
      (item) =>
        item.cycleId === cycleId && item.municipalityId === municipalityId,
    );
  },
  receiveSample(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
  ) {
    const sample = mockApiData.amostras.find(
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
  },
  startSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
  ) {
    const sample = mockApiData.amostras.find(
      (item) => item.id === sampleId && item.municipalityId === municipalityId,
    );
    if (!sample || sample.status !== "RECEBIDA") return null;
    Object.assign(sample, {
      status: "EM_ANALISE",
      analiseIniciadaEm: new Date().toISOString(),
      analistaId: actorId,
    });
    return sample;
  },
  completeSampleAnalysis(
    sampleId: string,
    municipalityId: string,
    actorId: string,
    values: Record<string, unknown>,
  ) {
    const sample = mockApiData.amostras.find(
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
  },
  recordStockMovement(
    product: Record<string, unknown>,
    input: Record<string, unknown>,
    municipalityId: string,
    actorId: string,
  ) {
    const quantity = Number(input.quantidade);
    const priorBalance = Number(product.saldo ?? 0);
    let nextBalance: number;
    if (input.tipo === "ENTRADA") nextBalance = priorBalance + quantity;
    else if (input.tipo === "SAIDA") nextBalance = priorBalance - quantity;
    else nextBalance = quantity;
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
    stockMovements.push(row);
    return row;
  },
  stockMovements(municipalityId: string) {
    return stockMovements.filter(
      (item) => item.municipalityId === municipalityId,
    );
  },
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
        {
          status: "ABERTO",
          em: new Date().toISOString(),
          por: actorId,
        },
      ],
      origem: "MOCK",
    });
    sanitationRows.push(row);
    return row;
  },
  sanitationRows(municipalityId: string) {
    return sanitationRows.filter(
      (item) => item.municipalityId === municipalityId,
    );
  },
  updateSanitationStatus(
    occurrenceId: string,
    municipalityId: string,
    status: string,
    actorId: string,
    observacao?: string,
  ) {
    const occurrence = sanitationRows.find(
      (item) =>
        item.id === occurrenceId && item.municipalityId === municipalityId,
    );
    if (!occurrence) return null;
    const previous = Array.isArray(occurrence.historico)
      ? occurrence.historico
      : [];
    Object.assign(occurrence, {
      status,
      ...(observacao ? { observacoes: observacao } : {}),
      atualizadoEm: new Date().toISOString(),
      historico: [
        ...previous,
        { status, em: new Date().toISOString(), por: actorId, observacao },
      ],
    });
    return occurrence;
  },
};
