import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { FieldVisitDTO, SectorPropertyDTO } from "@/app/api/contracts";
import {
  countUnvisitedProperties,
  cycleKey,
  filterProperties,
  groupProperties,
  isLastWeekOfCycle,
  normalizePropertySearch,
  outcomeForProperty,
  propertyNeedsAlert,
} from "@/app/shared/visitas/visit-presentation";

function makeVisit(
  date: string,
  acesso: FieldVisitDTO["acesso"],
): FieldVisitDTO {
  return {
    id: `visit-${date}-${acesso}`,
    revisaoId: `revision-${date}`,
    jornadaId: "journey-test",
    itemPlanejamentoId: "planning-item-test",
    modalidadeVersaoId: "mode-test",
    autorId: "ace-test",
    dataAtividade: date,
    lancadaEm: `${date}T12:00:00-03:00`,
    acesso,
    statusConteudo: "CONCLUIDO",
    formulario: {
      atividade: "LI",
      horaEntrada: "09:00",
      tipoVisita: "N",
      supervisor: "Gestor ACE",
      sequenciaNumero: 1,
      depositos: { A1: 1, A2: 0, B: 0, C: 0, D1: 0, D2: 0, E: 0 },
      imovelInspecionado: true,
      amostraInicial: 0,
      amostraFinal: 0,
      quantidadeTubitos: 0,
      depositosEliminados: 0,
      imovelTratado: false,
      larvicida1Tipo: "",
      larvicida1Quantidade: 0,
      larvicida1Depositos: 0,
      larvicida2Tipo: "",
      larvicida2Quantidade: 0,
      larvicida2Depositos: 0,
      perifocalTipo: "",
      perifocalCargas: 0,
      observacoes: "",
    },
    posicao: {
      latitude: -8.01,
      longitude: -35.01,
      origem: "CADASTRO_DEMO",
      precisaoMetros: 10,
    },
    operacaoSync: {
      id: "sync-test",
      operationUuid: `operation-${date}`,
      deviceId: "device-test",
      baseVersion: 1,
      status: "RECEBIDA",
      recebidaEm: `${date}T12:00:00-03:00`,
    },
  };
}

function makeProperty(
  id: string,
  overrides: Partial<SectorPropertyDTO> = {},
): SectorPropertyDTO {
  return {
    id,
    imovelVersaoId: `version-${id}`,
    codigoLocal: id,
    logradouro: "Rua das Palmeiras",
    numero: "10",
    tipo: "RESIDENCIAL",
    situacaoCadastral: "ATIVO",
    zona: "URBANA",
    territorioId: "territorio-test",
    territorioVersaoId: "territorio-version-test",
    setor: "1",
    quarteirao: "1",
    bairro: "Centro",
    lado: "NORTE",
    sequenciaPercurso: 1,
    coordenadas: {
      latitude: -8.01,
      longitude: -35.01,
      origem: "CADASTRO_DEMO",
    },
    pontoMapa: { x: 0.5, y: 0.5 },
    ultimaVisita: null,
    ...overrides,
  };
}

function localDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

describe("regras da listagem de imóveis do ACE", () => {
  test("normaliza acentos, caixa, espaços e entradas opcionais da busca", () => {
    assert.equal(normalizePropertySearch("  Rua do Açude  "), "rua do acude");
    assert.equal(normalizePropertySearch(null), "");
    assert.equal(normalizePropertySearch(10), "10");
  });

  test("classifica somente a visita mais recente no ciclo selecionado", () => {
    const now = new Date();
    const currentCycle = cycleKey(now);
    const currentDate = localDate(now);
    const previousCycleDate = localDate(
      new Date(now.getFullYear(), now.getMonth() - 2, 15),
    );
    const property = makeProperty("property-current", {
      ultimaVisita: makeVisit(currentDate, "RECUSA"),
    });

    assert.equal(outcomeForProperty(property, currentCycle), "RECUSA");
    assert.equal(
      outcomeForProperty(
        property,
        cycleKey(new Date(`${previousCycleDate}T12:00:00`)),
      ),
      "NAO_VISITADO",
    );
    assert.equal(
      outcomeForProperty(makeProperty("property-empty"), currentCycle),
      "NAO_VISITADO",
    );
  });

  test("apresenta situações persistidas de trabalhada, fechada, recusada e desocupada", () => {
    const now = new Date();
    const cycle = cycleKey(now);
    const date = localDate(now);
    const makeWithSituation = (
      acesso: FieldVisitDTO["acesso"],
      situacao: NonNullable<FieldVisitDTO["situacao"]>,
    ) =>
      makeProperty(`property-${situacao}`, {
        ultimaVisita: { ...makeVisit(date, acesso), situacao },
      });

    assert.equal(
      outcomeForProperty(makeWithSituation("REALIZADO", "TRABALHADO"), cycle),
      "VISITADO",
    );
    assert.equal(
      outcomeForProperty(makeWithSituation("FECHADO", "FECHADA"), cycle),
      "FECHADO",
    );
    assert.equal(
      outcomeForProperty(makeWithSituation("RECUSA", "RECUSADA"), cycle),
      "RECUSA",
    );
    assert.equal(
      outcomeForProperty(makeWithSituation("FECHADO", "DESOCUPADO"), cycle),
      "DESOCUPADO",
    );
  });

  test("busca número exato, trecho do logradouro e número do quarteirão", () => {
    const cycle = cycleKey(new Date());
    const properties = [
      makeProperty("number-10", { numero: "10", sequenciaPercurso: 1 }),
      makeProperty("street-10", {
        numero: "22",
        logradouro: "Rua 10 de Maio",
        sequenciaPercurso: 2,
      }),
      makeProperty("block-10", {
        numero: "30",
        quarteirao: "Setor 10",
        sequenciaPercurso: 3,
      }),
      makeProperty("number-110", { numero: "110", sequenciaPercurso: 4 }),
    ];

    assert.deepEqual(
      filterProperties(properties, cycle, "TODOS", "10").map(({ id }) => id),
      ["number-10", "street-10", "block-10"],
    );
    assert.deepEqual(
      filterProperties(properties, cycle, "TODOS", "acude").map(({ id }) => id),
      [],
    );
  });

  test("filtro de pendências mantém recusas e imóveis fechados", () => {
    const now = new Date();
    const cycle = cycleKey(now);
    const date = localDate(now);
    const properties = [
      makeProperty("recusa", { ultimaVisita: makeVisit(date, "RECUSA") }),
      makeProperty("fechado", { ultimaVisita: makeVisit(date, "FECHADO") }),
      makeProperty("realizado", {
        ultimaVisita: makeVisit(date, "REALIZADO"),
      }),
      makeProperty("sem-visita"),
    ];

    assert.deepEqual(
      filterProperties(properties, cycle, "PENDENCIAS", "").map(({ id }) => id),
      ["recusa", "fechado"],
    );
    assert.deepEqual(
      filterProperties(properties, cycle, "NAO_VISITADOS", "").map(
        ({ id }) => id,
      ),
      ["sem-visita"],
    );
    assert.equal(countUnvisitedProperties(properties, cycle), 1);
  });

  test("ordena dentro do quarteirão por pendência e depois percurso", () => {
    const now = new Date();
    const cycle = cycleKey(now);
    const date = localDate(now);
    const properties = [
      makeProperty("visited", {
        quarteirao: "1",
        sequenciaPercurso: 1,
        ultimaVisita: makeVisit(date, "REALIZADO"),
      }),
      makeProperty("closed", {
        quarteirao: "1",
        sequenciaPercurso: 2,
        ultimaVisita: makeVisit(date, "FECHADO"),
      }),
      makeProperty("unvisited", {
        quarteirao: "1",
        sequenciaPercurso: 3,
      }),
      makeProperty("refusal", {
        quarteirao: "1",
        sequenciaPercurso: 4,
        ultimaVisita: makeVisit(date, "RECUSA"),
      }),
    ];
    const groups = groupProperties(properties, "quarteirao", cycle);

    assert.deepEqual(
      groups.map(([block]) => block),
      ["1"],
    );
    assert.deepEqual(
      groups[0][1].map(({ id }) => id),
      ["unvisited", "refusal", "closed", "visited"],
    );
    assert.deepEqual(
      properties.map(({ id }) => id),
      ["visited", "closed", "unvisited", "refusal"],
    );
  });

  test("alerta aparece no fim do ciclo ou quando o território exige", () => {
    const unvisited = makeProperty("unvisited");
    assert.equal(isLastWeekOfCycle("2026-6", new Date(2026, 11, 28)), true);
    assert.equal(isLastWeekOfCycle("2026-5", new Date(2026, 11, 28)), false);
    assert.equal(
      propertyNeedsAlert(unvisited, "2026-6", new Date(2026, 11, 28)),
      true,
    );
    assert.equal(
      propertyNeedsAlert(unvisited, "2026-6", new Date(2026, 11, 10)),
      false,
    );
    assert.equal(
      propertyNeedsAlert(
        makeProperty("alert", { alertaBairro: true }),
        "2026-2",
        new Date(2026, 3, 1),
      ),
      true,
    );
  });
});
