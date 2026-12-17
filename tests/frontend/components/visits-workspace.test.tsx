import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { FieldVisitDTO, SectorPropertyDTO } from "@/app/api/contracts";
import { ConsolidatedReports } from "@/components/digitacao/consolidated-reports";
import { VisitsWorkspace } from "@/components/visitas/visits-workspace";

function visit(id: string, date: string): FieldVisitDTO {
  return {
    id,
    revisaoId: `revision-${id}`,
    jornadaId: "journey-ui",
    itemPlanejamentoId: "planning-ui",
    modalidadeVersaoId: "mode-ui",
    autorId: "ace-ui",
    dataAtividade: date,
    lancadaEm: `${date}T12:00:00-03:00`,
    acesso: "REALIZADO",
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
      id: `sync-${id}`,
      operationUuid: `operation-${id}`,
      deviceId: "device-ui",
      baseVersion: 1,
      status: "RECEBIDA",
      recebidaEm: `${date}T12:00:00-03:00`,
    },
  };
}

function property(
  id: string,
  ultimaVisita: FieldVisitDTO | null,
): SectorPropertyDTO {
  return {
    id,
    imovelVersaoId: `version-${id}`,
    codigoLocal: id,
    logradouro: "Rua das Palmeiras",
    numero: id === "property-visited" ? "10" : "12",
    tipo: "RESIDENCIAL",
    situacaoCadastral: "ATIVO",
    zona: "URBANA",
    territorioId: "territory-ui",
    territorioVersaoId: "territory-version-ui",
    setor: "1",
    quarteirao: "1",
    bairro: "Centro",
    lado: "NORTE",
    sequenciaPercurso: id === "property-unvisited" ? 1 : 2,
    coordenadas: {
      latitude: -8.01,
      longitude: -35.01,
      origem: "CADASTRO_DEMO",
    },
    pontoMapa: { x: 0.5, y: 0.5 },
    ultimaVisita,
  };
}

function dateInCurrentCycle() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

describe("interface da lista operacional do ACE", () => {
  test("mostra imóveis visitados e sem visita, filtros acessíveis e links da ficha", () => {
    const markup = renderToStaticMarkup(
      React.createElement(VisitsWorkspace, {
        properties: [
          property("property-unvisited", null),
          property("property-visited", visit("visit-ui", dateInCurrentCycle())),
        ],
      }),
    );

    assert.match(markup, /2 imóveis atribuídos · 1 sem visita neste ciclo/);
    assert.match(markup, /Sem visita/);
    assert.match(markup, /1 dep\./);
    assert.match(markup, /Buscar imóvel/);
    assert.match(markup, /aria-pressed="true"[^>]*>Quarteirão/);
    assert.match(markup, /aria-pressed="true"[^>]*>Todos/);
    assert.match(markup, /href="\/visitas\/property-unvisited\?ciclo=/);
    assert.match(markup, /href="\/visitas\/property-visited\?ciclo=/);
  });

  test("mostra o estado vazio quando a API retorna lista sem imóveis", () => {
    const markup = renderToStaticMarkup(
      React.createElement(VisitsWorkspace, { properties: [] }),
    );
    assert.match(markup, /0 imóveis atribuídos · 0 sem visita neste ciclo/);
    assert.match(markup, /Nenhum imóvel encontrado\./);
  });

  test("preserva o ciclo ativo da API mesmo fora das opções recentes do navegador", () => {
    const markup = renderToStaticMarkup(
      React.createElement(VisitsWorkspace, {
        properties: [],
        initialCycle: "2025-6",
      }),
    );

    assert.match(markup, /value="2025-6"/);
    assert.match(markup, /novembro–dezembro \/ 2025/);
  });
});

describe("interface dos relatórios consolidados", () => {
  test("usa aviso amigável quando a API está indisponível", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ConsolidatedReports, {
        initialUnavailable: true,
        aces: [],
        onGenerate: async () => ({}),
      }),
    );

    assert.match(markup, /role="alert"/);
    assert.match(markup, /Não foi possível carregar o relatório agora/);
    assert.match(markup, /Gerar consolidado/);
    assert.doesNotMatch(markup, /ECONNREFUSED|stack trace|localhost:4000/);
  });

  test("explica quando não há visitas no período consultado", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ConsolidatedReports, {
        initialReport: { data: { visitas: 0, dias: [] } },
        aces: [],
        onGenerate: async () => ({}),
      }),
    );

    assert.match(markup, /Não encontramos visitas para esse período/);
  });
});
