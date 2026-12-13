import crypto from "node:crypto";
import { properties as imoveisMockados } from "../data/properties";
import { mockCycles as ciclosMockados } from "../data/territories";

export type StoredRecord = Record<string, unknown> & { id: string };
const PREFEITURAS_DEMONSTRACAO = ["lagoa-de-itaenga", "recife"] as const;

const IDS_ACES_LAGOA = ["u-4", "u-5", "u-8", "u-10"];
const IDS_ACES_RECIFE = ["recife-u-4", "recife-u-5"];
const IMOVEIS_ATRIBUIDOS = imoveisMockados.filter(
  (imovel) => imovel.assignedAceId,
);
const PERCENTUAL_COBERTURA_INICIAL_POR_ACE: Record<string, number> = {
  "u-4": 95,
  "u-5": 99,
  "u-8": 98,
  "u-10": 90,
};

function imoveisElegiveisParaVisitaDemonstrativa(
  idPrefeitura: string,
  idAce: string,
) {
  const imoveisDoAce = IMOVEIS_ATRIBUIDOS.filter(
    (imovel) =>
      imovel.municipalityId === idPrefeitura && imovel.assignedAceId === idAce,
  );
  if (idPrefeitura !== "lagoa-de-itaenga") return imoveisDoAce;

  const percentual = PERCENTUAL_COBERTURA_INICIAL_POR_ACE[idAce] ?? 0;
  const quantidadeVisitada = Math.round(
    (imoveisDoAce.length * percentual) / 100,
  );
  return imoveisDoAce.slice(0, quantidadeVisitada);
}

type ImovelDemonstrativoComPrefeitura = {
  imovel: (typeof IMOVEIS_ATRIBUIDOS)[number];
  idPrefeitura: string;
};

const IMOVEIS_COM_VISITAS_INICIAIS =
  PREFEITURAS_DEMONSTRACAO.flatMap<ImovelDemonstrativoComPrefeitura>(
    (idPrefeitura) => {
      if (idPrefeitura === "lagoa-de-itaenga") {
        return IDS_ACES_LAGOA.flatMap((idAce) =>
          imoveisElegiveisParaVisitaDemonstrativa(idPrefeitura, idAce).map(
            (imovel) => ({ imovel, idPrefeitura }),
          ),
        );
      }

      const imoveisDaPrefeitura = IMOVEIS_ATRIBUIDOS.filter(
        (imovel) => imovel.municipalityId === idPrefeitura,
      );
      const bairros = [
        ...new Set(imoveisDaPrefeitura.map((imovel) => imovel.neighborhood)),
      ];
      return bairros.flatMap((bairro, indice) => {
        const imoveisDoBairro = imoveisDaPrefeitura.filter(
          (imovel) => imovel.neighborhood === bairro,
        );
        const cobertura = 30 + (indice * 40) / Math.max(1, bairros.length - 1);
        return imoveisDoBairro
          .slice(0, Math.round((imoveisDoBairro.length * cobertura) / 100))
          .map((imovel) => ({ imovel, idPrefeitura }));
      });
    },
  );
const visitas: StoredRecord[] = IMOVEIS_COM_VISITAS_INICIAIS.map(
  ({ imovel, idPrefeitura }, indice) => {
    const idsAces =
      idPrefeitura === "recife" ? IDS_ACES_RECIFE : IDS_ACES_LAGOA;
    const idAce = imovel.assignedAceId ?? idsAces[indice % idsAces.length];
    const dataAtividade = `2026-11-${String(17 + (indice % 6)).padStart(2, "0")}`;
    const visitaConcluida = indice % 19 !== 0 && indice % 17 !== 0;
    return {
      id: `visita-seed-${indice + 1}`,
      municipalityId: idPrefeitura,
      imovelId: imovel.id,
      aceId: idAce,
      cicloId:
        idPrefeitura === "recife" ? "recife-ciclo-2026-6" : "ciclo-2026-6",
      acesso:
        indice % 19 === 0
          ? "RECUSA"
          : indice % 17 === 0
            ? "FECHADO"
            : "REALIZADO",
      dataAtividade,
      formulario: {
        depositos: {
          A1: visitaConcluida ? indice % 3 : 0,
          A2: visitaConcluida ? indice % 2 : 0,
          B: visitaConcluida ? (indice + 1) % 4 : 0,
          C: visitaConcluida ? indice % 2 : 0,
          D1: visitaConcluida ? indice % 3 : 0,
          D2: visitaConcluida ? (indice + 1) % 3 : 0,
          E: visitaConcluida ? indice % 2 : 0,
        },
        imovelInspecionado: visitaConcluida,
        quantidadeTubitos: visitaConcluida && indice % 5 === 0 ? 2 : 0,
        depositosEliminados: visitaConcluida ? indice % 3 : 0,
        imovelTratado: visitaConcluida && indice % 4 === 0,
      },
      statusConteudo: "CONCLUIDO",
      status: "SINCRONIZADO",
      origem: "MOCK_SEED",
      createdAt: `${dataAtividade}T08:00:00-03:00`,
    };
  },
);

/** Registros históricos determinísticos para permitir comparar ciclos no protótipo. */
const visitasHistoricas: StoredRecord[] = ciclosMockados
  .filter((ciclo) => ciclo.status === "ENCERRADO")
  .flatMap((ciclo) => {
    const numeroCiclo = Number(ciclo.id.match(/-(\d+)$/)?.[1] ?? 0);
    const inicioCiclo = new Date(`${ciclo.inicio}T12:00:00-03:00`);
    const fimCiclo = new Date(`${ciclo.fim}T12:00:00-03:00`);
    const diasNoCiclo =
      Math.floor((fimCiclo.getTime() - inicioCiclo.getTime()) / 86400000) + 1;
    const percentualCobertura = 40 + numeroCiclo * 5;
    const imoveisDaPrefeitura = IMOVEIS_ATRIBUIDOS.filter(
      (imovel) => imovel.municipalityId === ciclo.municipalityId,
    );

    return imoveisDaPrefeitura.flatMap((imovel, indice) => {
      const pontuacao = (indice * 37 + numeroCiclo * 19) % 100;
      if (pontuacao >= percentualCobertura) return [];

      const dataVisita = new Date(inicioCiclo);
      dataVisita.setDate(dataVisita.getDate() + ((indice * 13) % diasNoCiclo));
      const dataAtividade = dataVisita.toISOString().slice(0, 10);
      const resultadoAcesso =
        indice % 23 === 0
          ? "RECUSA"
          : indice % 17 === 0
            ? "FECHADO"
            : "REALIZADO";
      const visitaConcluida = resultadoAcesso === "REALIZADO";
      const numeroImovel = Number(imovel.number) || indice + 1;

      return [
        {
          id: `visita-seed-${ciclo.id}-${imovel.id}`,
          municipalityId: ciclo.municipalityId,
          imovelId: imovel.id,
          aceId: imovel.assignedAceId,
          cicloId: ciclo.id,
          acesso: resultadoAcesso,
          dataAtividade,
          formulario: {
            atividade: numeroCiclo % 2 === 0 ? "LI_T" : "LI",
            horaEntrada: `08:${String(indice % 60).padStart(2, "0")}`,
            tipoVisita: indice % 6 === 0 ? "R" : "N",
            supervisor: "Gestor ACE",
            sequenciaNumero: indice % 3,
            depositos: {
              A1: visitaConcluida ? indice % 3 : 0,
              A2: visitaConcluida ? indice % 2 : 0,
              B: visitaConcluida ? (indice + 1) % 4 : 0,
              C: visitaConcluida ? indice % 2 : 0,
              D1: visitaConcluida ? indice % 3 : 0,
              D2: visitaConcluida ? (indice + 1) % 3 : 0,
              E: visitaConcluida ? indice % 2 : 0,
            },
            imovelInspecionado: visitaConcluida,
            amostraInicial:
              visitaConcluida && indice % 5 === 0 ? 2000 + numeroImovel : 0,
            amostraFinal:
              visitaConcluida && indice % 5 === 0 ? 2001 + numeroImovel : 0,
            quantidadeTubitos: visitaConcluida && indice % 5 === 0 ? 2 : 0,
            depositosEliminados: visitaConcluida ? indice % 3 : 0,
            imovelTratado: visitaConcluida && indice % 4 === 0,
          },
          statusConteudo: "CONCLUIDO",
          status: "SINCRONIZADO",
          origem: "MOCK_SEED_HISTORICO",
          createdAt: `${dataAtividade}T08:00:00-03:00`,
        },
      ];
    });
  });
visitas.push(...visitasHistoricas);

/**
 * Visitas demonstrativas para relatórios diários de novembro e dezembro de
 * 2026. Cada ACE recebe pelo menos 50 registros em cada dia útil. A geração
 * é determinística, preserva os registros já existentes e evita repetir o
 * mesmo imóvel na mesma data.
 */
function gerarVisitasDemonstrativasEmDiasUteis() {
  const registrosGerados: StoredRecord[] = [];
  const chavesImovelDataExistentes = new Set(
    visitas.map(
      (visita) => `${visita.imovelId}:${String(visita.dataAtividade ?? "")}`,
    ),
  );
  const acesPorPrefeitura = new Map<string, string[]>([
    ["lagoa-de-itaenga", IDS_ACES_LAGOA],
    ["recife", IDS_ACES_RECIFE],
  ]);
  const datasUteis: string[] = [];

  for (let mes = 11; mes <= 12; mes += 1) {
    const diasNoMes = new Date(Date.UTC(2026, mes, 0)).getUTCDate();
    for (let dia = 1; dia <= diasNoMes; dia += 1) {
      const data = new Date(Date.UTC(2026, mes - 1, dia));
      const diaDaSemana = data.getUTCDay();
      if (diaDaSemana !== 0 && diaDaSemana !== 6) {
        datasUteis.push(
          `2026-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`,
        );
      }
    }
  }

  for (const [idPrefeitura, idsAces] of acesPorPrefeitura) {
    const cicloId =
      idPrefeitura === "recife" ? "recife-ciclo-2026-6" : "ciclo-2026-6";
    for (const [indiceData, dataAtividade] of datasUteis.entries()) {
      for (const [indiceAce, idAce] of idsAces.entries()) {
        const imoveisElegiveis = imoveisElegiveisParaVisitaDemonstrativa(
          idPrefeitura,
          idAce,
        );
        let quantidadeAdicionada = 0;
        const indiceInicial =
          (indiceData * 50) % Math.max(1, imoveisElegiveis.length);

        for (
          let deslocamento = 0;
          deslocamento < imoveisElegiveis.length && quantidadeAdicionada < 50;
          deslocamento += 1
        ) {
          const imovel =
            imoveisElegiveis[
              (indiceInicial + deslocamento) % imoveisElegiveis.length
            ];
          if (!imovel) continue;
          const chaveImovelData = `${imovel.id}:${dataAtividade}`;
          if (chavesImovelDataExistentes.has(chaveImovelData)) continue;

          const sequencia =
            indiceData * 200 + indiceAce * 50 + quantidadeAdicionada;
          const resultadoAcesso =
            sequencia % 29 === 0
              ? "RECUSA"
              : sequencia % 23 === 0
                ? "FECHADO"
                : "REALIZADO";
          const visitaConcluida = resultadoAcesso === "REALIZADO";
          const indiceVisita = sequencia + 1;
          const criadoEm = `${dataAtividade}T${String(7 + (quantidadeAdicionada % 9)).padStart(2, "0")}:${String((quantidadeAdicionada * 7) % 60).padStart(2, "0")}:00-03:00`;

          registrosGerados.push({
            id: `visita-demo-${idPrefeitura}-${dataAtividade}-${idAce}-${String(quantidadeAdicionada + 1).padStart(2, "0")}`,
            municipalityId: idPrefeitura,
            imovelId: imovel.id,
            aceId: idAce,
            cicloId,
            acesso: resultadoAcesso,
            dataAtividade,
            formulario: {
              atividade: sequencia % 3 === 0 ? "LI_T" : "LI",
              horaEntrada: criadoEm.slice(11, 16),
              tipoVisita: sequencia % 8 === 0 ? "R" : "N",
              supervisor: "Gestor ACE",
              depositos: {
                A1: visitaConcluida ? sequencia % 3 : 0,
                A2: visitaConcluida ? (sequencia + 1) % 3 : 0,
                B: visitaConcluida ? (sequencia + 2) % 4 : 0,
                C: visitaConcluida ? sequencia % 2 : 0,
                D1: visitaConcluida ? (sequencia + 1) % 3 : 0,
                D2: visitaConcluida ? (sequencia + 2) % 3 : 0,
                E: visitaConcluida ? sequencia % 2 : 0,
              },
              imovelInspecionado: visitaConcluida,
              amostraInicial:
                visitaConcluida && sequencia % 11 === 0
                  ? 3000 + indiceVisita
                  : 0,
              amostraFinal:
                visitaConcluida && sequencia % 11 === 0
                  ? 3001 + indiceVisita
                  : 0,
              quantidadeTubitos:
                visitaConcluida && sequencia % 11 === 0 ? 2 : 0,
              depositosEliminados: visitaConcluida ? sequencia % 3 : 0,
              imovelTratado: visitaConcluida && sequencia % 5 === 0,
              larvicida1Tipo:
                visitaConcluida && sequencia % 5 === 0 ? "Pyriproxyfen" : "",
              larvicida1Quantidade:
                visitaConcluida && sequencia % 5 === 0 ? 1 : 0,
              larvicida1Depositos:
                visitaConcluida && sequencia % 5 === 0 ? 1 : 0,
            },
            statusConteudo: "CONCLUIDO",
            status: "SINCRONIZADO",
            origem: "MOCK_RELATORIO_DIARIO",
            createdAt: criadoEm,
          });
          chavesImovelDataExistentes.add(chaveImovelData);
          quantidadeAdicionada += 1;
        }
      }
    }
  }

  return registrosGerados;
}

visitas.push(...gerarVisitasDemonstrativasEmDiasUteis());
const occurrences: StoredRecord[] = [];
const attachments: StoredRecord[] = [];
const returns: StoredRecord[] = visitas
  .filter((visit) => visit.acesso === "RECUSA" || visit.acesso === "FECHADO")
  .map((visit, index) => ({
    id: `retorno-seed-${index + 1}`,
    municipalityId: String(visit.municipalityId),
    imovelId: visit.imovelId,
    aceId: visit.aceId,
    cicloId: visit.cicloId,
    motivo: visit.acesso === "RECUSA" ? "RECUSA" : "FECHADO",
    status: "PENDENTE",
    createdAt: visit.createdAt,
  }));
const assignments: StoredRecord[] = Array.from({ length: 60 }, (_, index) => ({
  id: `atribuicao-${index + 1}`,
  municipalityId: "lagoa-de-itaenga",
  quarteiraoId: `quarteirao-${index + 1}`,
  aceId:
    index < 12
      ? IDS_ACES_LAGOA[0]
      : index < 27
        ? IDS_ACES_LAGOA[1]
        : index < 44
          ? IDS_ACES_LAGOA[2]
          : IDS_ACES_LAGOA[3],
  cicloId: "ciclo-2026-6",
  origem: "MOCK",
  createdAt: "2026-11-01T08:00:00-03:00",
})).concat(
  Array.from({ length: 91 }, (_, index) => ({
    id: `recife-atribuicao-${index + 1}`,
    municipalityId: "recife",
    quarteiraoId: `recife-quarteirao-${index + 1}`,
    aceId: IDS_ACES_RECIFE[index < 46 ? 0 : 1],
    cicloId: "recife-ciclo-2026-6",
    origem: "MOCK",
    createdAt: "2026-11-01T08:00:00-03:00",
  })),
);
function congelarSeed<T>(valor: T): T {
  if (valor && typeof valor === "object" && !Object.isFrozen(valor)) {
    Object.freeze(valor);
    for (const item of Object.values(valor)) congelarSeed(item);
  }
  return valor;
}

const VISITAS_INICIAIS = congelarSeed(visitas);
const OCORRENCIAS_INICIAIS = congelarSeed(occurrences);
const ANEXOS_INICIAIS = congelarSeed(attachments);
const RETORNOS_INICIAIS = congelarSeed(returns);
const ATRIBUICOES_INICIAIS = congelarSeed(assignments);

function stableValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableValue);
  if (typeof value !== "object" || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, item]) => [key, stableValue(item)]),
  );
}

function fingerprint(value: unknown) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(stableValue(value)))
    .digest("hex");
}

function idempotencyKey(municipalityId: string, operationUuid: string) {
  return `${municipalityId}:${operationUuid}`;
}

function record(
  prefix: string,
  payload: Record<string, unknown>,
): StoredRecord {
  return { ...payload, id: `${prefix}-${crypto.randomUUID()}` };
}

export interface AceMemoryStoreSeed {
  visits?: StoredRecord[];
  occurrences?: StoredRecord[];
  attachments?: StoredRecord[];
  returns?: StoredRecord[];
  assignments?: StoredRecord[];
}

/** Store de ACE independente por instância; os seeds compartilhados são imutáveis. */
export class InMemoryAceOperationsStore {
  private readonly visitRows: StoredRecord[];
  private readonly occurrenceRows: StoredRecord[];
  private readonly attachmentRows: StoredRecord[];
  private readonly returnRows: StoredRecord[];
  private readonly assignmentRows: StoredRecord[];
  private readonly syncOperationRows = new Map<string, StoredRecord[]>();
  private readonly visitIdempotencyRows = new Map<
    string,
    { actorId: string; fingerprint: string }
  >();
  private readonly syncIdempotencyRows = new Map<
    string,
    { actorId: string; fingerprint: string }
  >();

  constructor(seed: AceMemoryStoreSeed = {}) {
    this.visitRows = structuredClone(seed.visits ?? VISITAS_INICIAIS);
    this.occurrenceRows = structuredClone(
      seed.occurrences ?? OCORRENCIAS_INICIAIS,
    );
    this.attachmentRows = structuredClone(seed.attachments ?? ANEXOS_INICIAIS);
    this.returnRows = structuredClone(seed.returns ?? RETORNOS_INICIAIS);
    this.assignmentRows = structuredClone(
      seed.assignments ?? ATRIBUICOES_INICIAIS,
    );
  }

  createVisit(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
    operationUuid: string,
  ) {
    const key = idempotencyKey(municipalityId, operationUuid);
    const digest = fingerprint(payload);
    const existingVisit = this.visitRows.find(
      (item) =>
        item.municipalityId === municipalityId &&
        item.operationUuid === operationUuid,
    );
    if (existingVisit) {
      const prior = this.visitIdempotencyRows.get(key);
      if (prior?.actorId === userId && prior.fingerprint === digest) {
        return { outcome: "replayed" as const, record: existingVisit };
      }
      return { outcome: "conflict" as const, record: existingVisit };
    }
    const { datasTentativas, ...formulario } = payload;
    const item = record("visita", {
      ...formulario,
      datasTentativas: Array.isArray(datasTentativas)
        ? datasTentativas
        : [
            String(
              formulario.dataAtividade ?? new Date().toISOString().slice(0, 10),
            ),
          ],
      operationUuid,
      municipalityId,
      aceId: userId,
      formulario,
      statusConteudo: "CONCLUIDO",
      operacaoSync: {
        operationUuid,
        status: "RECEBIDA",
        recebidaEm: new Date().toISOString(),
      },
      createdAt: new Date().toISOString(),
      status: "SINCRONIZADO",
      origem: "API_MOCK",
    });
    this.visitRows.push(item);
    this.visitIdempotencyRows.set(key, {
      actorId: userId,
      fingerprint: digest,
    });
    return { outcome: "created" as const, record: item };
  }
  visit(id: string, municipalityId: string) {
    return (
      this.visitRows.find(
        (item) => item.id === id && item.municipalityId === municipalityId,
      ) ?? null
    );
  }
  visitsByProperty(propertyId: string, municipalityId: string) {
    return this.visitRows.filter(
      (item) =>
        item.imovelId === propertyId && item.municipalityId === municipalityId,
    );
  }
  visitsByAce(aceId: string, municipalityId: string) {
    return this.visitRows.filter(
      (item) => item.aceId === aceId && item.municipalityId === municipalityId,
    );
  }
  visits(filters: {
    aceId?: string;
    propertyId?: string;
    municipalityId: string;
  }) {
    return this.visitRows.filter(
      (item) =>
        (!filters.aceId || item.aceId === filters.aceId) &&
        (!filters.propertyId || item.imovelId === filters.propertyId) &&
        item.municipalityId === filters.municipalityId,
    );
  }
  latestVisit(propertyId: string, municipalityId: string) {
    return (
      this.visitsByProperty(propertyId, municipalityId).sort((left, right) =>
        String(right.dataAtividade ?? right.createdAt ?? "").localeCompare(
          String(left.dataAtividade ?? left.createdAt ?? ""),
        ),
      )[0] ?? null
    );
  }
  createOccurrence(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ) {
    const visit = this.visit(visitId, municipalityId);
    if (!visit) return null;
    const item = record("ocorrencia", {
      ...payload,
      municipalityId: visit.municipalityId,
      visitId,
      createdAt: new Date().toISOString(),
    });
    this.occurrenceRows.push(item);
    return item;
  }
  occurrences(visitId: string | undefined, municipalityId: string) {
    return visitId
      ? this.occurrenceRows.filter(
          (item) =>
            item.visitId === visitId && item.municipalityId === municipalityId,
        )
      : this.occurrenceRows.filter(
          (item) => item.municipalityId === municipalityId,
        );
  }
  createAttachment(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ) {
    const visit = this.visit(visitId, municipalityId);
    if (!visit) return null;
    const attachmentId = `anexo-${crypto.randomUUID()}`;
    const item: StoredRecord = {
      id: attachmentId,
      ...payload,
      municipalityId: visit.municipalityId,
      visitId,
      storage: {
        mode: "SIMULADO",
        objectKey: `mock-private/${visit.municipalityId}/${attachmentId}`,
        contentStored: false,
      },
      createdAt: new Date().toISOString(),
      status: "VALIDADO_MOCK",
    };
    this.attachmentRows.push(item);
    return item;
  }
  attachments(visitId: string, municipalityId: string) {
    return this.attachmentRows.filter(
      (item) =>
        item.visitId === visitId && item.municipalityId === municipalityId,
    );
  }
  createReturn(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
  ) {
    const item = record("retorno", {
      ...payload,
      municipalityId,
      aceId: userId,
      createdAt: new Date().toISOString(),
    });
    this.returnRows.push(item);
    return item;
  }
  returns(filters: {
    aceId?: string;
    propertyId?: string;
    cicloId?: string;
    municipalityId: string;
  }) {
    return this.returnRows.filter(
      (item) =>
        (!filters.aceId || item.aceId === filters.aceId) &&
        (!filters.propertyId || item.imovelId === filters.propertyId) &&
        (!filters.cicloId || item.cicloId === filters.cicloId) &&
        item.municipalityId === filters.municipalityId,
    );
  }
  async upsertAssignment(
    payload: Record<string, unknown>,
    municipalityId: string,
  ) {
    const current = this.assignmentRows.find(
      (item) =>
        item.quarteiraoId === payload.quarteiraoId &&
        item.municipalityId === municipalityId,
    );
    if (current)
      return Object.assign(
        current,
        {
          quarteiraoId: payload.quarteiraoId,
          aceId: payload.aceId,
          cicloId: payload.cicloId,
          municipalityId,
        },
        {
          updatedAt: new Date().toISOString(),
        },
      );
    const item = record("atribuicao", {
      ...payload,
      municipalityId,
      createdAt: new Date().toISOString(),
    });
    this.assignmentRows.push(item);
    return item;
  }
  assignments(aceId: string | undefined, municipalityId: string) {
    return this.assignmentRows.filter(
      (item) =>
        (!aceId || item.aceId === aceId) &&
        item.municipalityId === municipalityId,
    );
  }
  synchronize(
    operationUuid: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ) {
    const records = this.syncOperationRows.get(operationUuid) ?? [];
    const existing = records.find(
      (item) => item.municipalityId === municipalityId,
    );
    const key = idempotencyKey(municipalityId, operationUuid);
    const actorId = String(payload.userId ?? "");
    const digest = fingerprint(payload);
    if (existing) {
      const prior = this.syncIdempotencyRows.get(key);
      if (prior?.actorId === actorId && prior.fingerprint === digest)
        return { outcome: "replayed" as const, record: existing };
      return { outcome: "conflict" as const, record: existing };
    }
    const item = record("sync", {
      ...payload,
      operationUuid,
      municipalityId,
      status: "SINCRONIZADO",
      synchronizedAt: new Date().toISOString(),
    });
    this.syncOperationRows.set(operationUuid, [...records, item]);
    this.syncIdempotencyRows.set(key, { actorId, fingerprint: digest });
    return { outcome: "created" as const, record: item };
  }
  synchronization(operationUuid: string, municipalityId: string) {
    const records = this.syncOperationRows.get(operationUuid) ?? [];
    return (
      records.find((item) => item.municipalityId === municipalityId) ?? null
    );
  }
  synchronizations(municipalityId: string) {
    return [...this.syncOperationRows.values()]
      .flat()
      .filter((item) => item.municipalityId === municipalityId);
  }
}
