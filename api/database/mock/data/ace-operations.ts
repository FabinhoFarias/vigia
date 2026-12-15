import { properties as imoveisMockados } from "./properties";
import { mockCycles as ciclosMockados } from "./territories";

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
export const visitasHistoricas: StoredRecord[] = ciclosMockados
  .filter((ciclo) => ciclo.status === "ENCERRADO")
  .flatMap((ciclo) => {
    const numeroCiclo = Number(ciclo.id.match(/-(\d+)$/)?.[1] ?? 0);
    const inicioCiclo = new Date(`${ciclo.inicio}T12:00:00-03:00`);
    const fimCiclo = new Date(`${ciclo.fim}T12:00:00-03:00`);
    const diasNoCiclo =
      Math.floor((fimCiclo.getTime() - inicioCiclo.getTime()) / 86400000) + 1;
    const percentualCobertura =
      numeroCiclo === 3
        ? 94
        : numeroCiclo === 4
          ? 94
          : numeroCiclo === 5
            ? 95
            : 40 + numeroCiclo * 5;
    const gruposDeposito =
      numeroCiclo === 3
        ? { A1: 1, A2: 2, B: 3, C: 1, D1: 1, D2: 3, E: 1 }
        : numeroCiclo === 4
          ? { A1: 1, A2: 2, B: 2, C: 1, D1: 1, D2: 2, E: 1 }
          : { A1: 3, A2: 3, B: 1, C: 1, D1: 1, D2: 1, E: 1 };
    const positivosPorGrupo =
      numeroCiclo === 3
        ? { A1: 0, A2: 1, B: 1, C: 0, D1: 0, D2: 1, E: 0 }
        : numeroCiclo === 4
          ? { A1: 0, A2: 0, B: 1, C: 0, D1: 0, D2: 0, E: 0 }
          : { A1: 0, A2: 0, B: 0, C: 0, D1: 0, D2: 0, E: 0 };
    const intervaloPositividade =
      numeroCiclo === 3 ? 23 : numeroCiclo === 4 ? 45 : 120;
    const intervaloTratamento =
      numeroCiclo === 3 ? 2 : numeroCiclo === 4 ? 4 : 10;
    const imoveisDaPrefeitura = IMOVEIS_ATRIBUIDOS.filter(
      (imovel) => imovel.municipalityId === ciclo.municipalityId,
    );

    return imoveisDaPrefeitura.flatMap((imovel, indice) => {
      const pontuacao = (indice * 37 + numeroCiclo * 19) % 100;
      if (pontuacao >= percentualCobertura) return [];

      const dataVisita = new Date(inicioCiclo);
      dataVisita.setDate(dataVisita.getDate() + ((indice * 13) % diasNoCiclo));
      const dataAtividade = dataVisita.toISOString().slice(0, 10);
      const desocupado = indice % 37 === 0;
      const resultadoAcesso = desocupado
        ? "REALIZADO"
        : indice % 23 === 0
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
              A1: visitaConcluida ? indice % gruposDeposito.A1 : 0,
              A2: visitaConcluida ? indice % gruposDeposito.A2 : 0,
              B: visitaConcluida ? indice % gruposDeposito.B : 0,
              C: visitaConcluida ? indice % gruposDeposito.C : 0,
              D1: visitaConcluida ? indice % gruposDeposito.D1 : 0,
              D2: visitaConcluida ? indice % gruposDeposito.D2 : 0,
              E: visitaConcluida ? indice % gruposDeposito.E : 0,
            },
            depositosPositivos: visitaConcluida
              ? Object.fromEntries(
                  Object.entries(positivosPorGrupo).map(([tipo, maximo]) => [
                    tipo,
                    maximo && indice % intervaloPositividade === 1 ? 1 : 0,
                  ]),
                )
              : {},
            imovelInspecionado: visitaConcluida,
            imovelDesocupado: desocupado,
            amostraInicial:
              visitaConcluida && indice % 5 === 0 ? 2000 + numeroImovel : 0,
            amostraFinal:
              visitaConcluida && indice % 5 === 0 ? 2001 + numeroImovel : 0,
            quantidadeTubitos: visitaConcluida && indice % 5 === 0 ? 2 : 0,
            depositosEliminados: visitaConcluida ? indice % 3 : 0,
            imovelTratado: visitaConcluida && indice % 4 === 0,
            larvicida1Tipo:
              visitaConcluida && indice % intervaloTratamento === 0
                ? "Pyriproxyfen"
                : "",
            larvicida1Quantidade:
              visitaConcluida && indice % intervaloTratamento === 0
                ? numeroCiclo === 3
                  ? 2
                  : 1
                : 0,
            larvicida1Depositos:
              visitaConcluida && indice % intervaloTratamento === 0 ? 1 : 0,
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
    status: String(visit.cicloId).endsWith("-6")
      ? "PENDENTE"
      : index % 3 === 0
        ? "CONCLUIDO"
        : "PENDENTE",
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

/** Estrutura pública do seed de operações ACE, independente do adapter. */
export interface AceOperationsSeed {
  visits?: StoredRecord[];
  occurrences?: StoredRecord[];
  attachments?: StoredRecord[];
  returns?: StoredRecord[];
  assignments?: StoredRecord[];
}

/** Dados determinísticos de demonstração; cada composição recebe cópias isoladas. */
export function createInitialAceOperationsSeed(): Required<AceOperationsSeed> {
  return structuredClone({
    visits: VISITAS_INICIAIS,
    occurrences: OCORRENCIAS_INICIAIS,
    attachments: ANEXOS_INICIAIS,
    returns: RETORNOS_INICIAIS,
    assignments: ATRIBUICOES_INICIAIS,
  });
}
