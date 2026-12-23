import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { FieldVisitDTO, SectorPropertyDTO } from "@/app/api/contracts";
import { ConsolidatedReports } from "@/components/digitacao/consolidated-reports";
import { FieldHelp } from "@/components/plataforma/field-help";
import {
  PropertyVisitForm,
  ResidentPrivacyDialog,
} from "@/components/visitas/property-visit-form";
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

describe("interface da lista operacional do ACE", () => {
  test("explica o campo de observações direcionadas ao gestor", () => {
    const markup = renderToStaticMarkup(
      React.createElement(FieldHelp, { label: "Observações para o gestor" }),
    );

    assert.match(markup, /Observações para o gestor/);
    assert.match(markup, /intervenção ou conferência do gestor/);
  });

  test("mostra imóveis visitados e sem visita, filtros acessíveis e links da ficha", () => {
    const markup = renderToStaticMarkup(
      React.createElement(VisitsWorkspace, {
        properties: [
          property("property-unvisited", null),
          property("property-visited", visit("visit-ui", "2027-01-15")),
        ],
        availableCycles: [{ inicio: "2027-01-01", fim: "2027-02-28" }],
        initialCycle: "2027-1",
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
      React.createElement(VisitsWorkspace, {
        properties: [],
        availableCycles: [{ inicio: "2026-11-01", fim: "2026-12-31" }],
        initialCycle: "2026-6",
      }),
    );
    assert.match(markup, /0 imóveis atribuídos · 0 sem visita neste ciclo/);
    assert.match(markup, /Nenhum imóvel encontrado\./);
  });

  test("preserva o ciclo ativo da API mesmo fora das opções recentes do navegador", () => {
    const markup = renderToStaticMarkup(
      React.createElement(VisitsWorkspace, {
        properties: [],
        initialCycle: "2025-6",
        availableCycles: [{ inicio: "2025-11-01", fim: "2025-12-31" }],
      }),
    );

    assert.match(markup, /value="2025-6"/);
    assert.match(markup, /novembro–dezembro \/ 2025/);
  });
});

describe("consulta de moradores na ficha de visita", () => {
  test("modal mostra moradores e CPFs e cobre o shell com fundo branco", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ResidentPrivacyDialog, {
        property: {
          ...property("property-1", null),
          exibirDadosMoradorParaAce: true,
          mascararCpfParaAce: true,
          moradoresResponsaveis: [
            {
              statusVinculoAps: "CONFIRMADO",
              visivel: true,
              nomeCompleto: "Ana Beatriz Silva",
              cpf: "***.123.456-**",
            },
            {
              statusVinculoAps: "AMBIGUO",
              visivel: true,
              nomeCompleto: "João Miguel Santos",
              cpf: "***.654.321-**",
            },
          ],
        },
        onClose: () => undefined,
      }),
    );

    assert.match(markup, /bg-white\/95/);
    assert.match(markup, /z-\[9990\]/);
    assert.match(markup, /aria-modal="true"/);
    assert.match(markup, /Ana Beatriz Silva/);
    assert.match(markup, /\*\*\*\.123\.456-\*\*/);
    assert.match(
      markup,
      /não confirma com segurança o vínculo com a Atenção Básica/,
    );
  });

  test("imóvel de outro quarteirão mostra CPF completo quando a política permite", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ResidentPrivacyDialog, {
        property: {
          ...property("property-100", null),
          exibirDadosMoradorParaAce: true,
          mascararCpfParaAce: false,
          moradoresResponsaveis: [
            {
              statusVinculoAps: "CONFIRMADO",
              visivel: true,
              nomeCompleto: "Carlos Eduardo Lima",
              cpf: "12345678909",
            },
          ],
        },
        onClose: () => undefined,
      }),
    );

    assert.match(markup, /Carlos Eduardo Lima/);
    assert.match(markup, /CPF: 12345678909/);
    assert.doesNotMatch(markup, /CPFs são exibidos parcialmente/);
  });

  test("modal diferencia bloqueio de política, expediente e ausência de registro", () => {
    const states = [
      ["ACESSO_NEGADO", "não está autorizada"],
      ["FORA_DO_EXPEDIENTE", "A consulta está fora do expediente autorizado."],
      ["SEM_REGISTRO_MOCK", "Não há registros demonstrativos"],
    ] as const;

    for (const [statusConsultaMoradores, expectedMessage] of states) {
      const markup = renderToStaticMarkup(
        React.createElement(ResidentPrivacyDialog, {
          property: {
            ...property("property-state", null),
            statusConsultaMoradores,
            moradoresResponsaveis: [],
          },
          onClose: () => undefined,
        }),
      );
      assert.ok(markup.includes(expectedMessage));
    }
  });

  test("mostra a ação quando a política municipal habilita a consulta", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PropertyVisitForm, {
        property: {
          ...property("property-residents-enabled", null),
          exibirDadosMoradorParaAce: true,
          mascararCpfParaAce: true,
          moradoresResponsaveis: [
            {
              statusVinculoAps: "CONFIRMADO",
              visivel: true,
              nomeCompleto: "Ana Beatriz Silva",
              cpf: "***.123.456-**",
            },
            {
              statusVinculoAps: "AMBIGUO",
              visivel: true,
              nomeCompleto: "João Miguel Santos",
              cpf: "***.654.321-**",
            },
          ],
        },
        cycle: "2026-6",
        cycleId: "ciclo-2026-6",
      }),
    );

    assert.match(markup, /Ver moradores/);
    assert.match(markup, /aria-haspopup="dialog"/);
    assert.match(markup, /Observações para o gestor/);
    assert.match(markup, /name="observacoes"/);
    assert.doesNotMatch(markup, /Ana Beatriz Silva|João Miguel Santos/);
  });

  test("bloqueia a consulta e não renderiza dados quando a política desabilita", () => {
    const markup = renderToStaticMarkup(
      React.createElement(PropertyVisitForm, {
        property: {
          ...property("property-residents-disabled", null),
          exibirDadosMoradorParaAce: false,
          mascararCpfParaAce: true,
          moradoresResponsaveis: [
            {
              statusVinculoAps: "CONFIRMADO",
              visivel: true,
              nomeCompleto: "Nome que não pode vazar",
              cpf: "12345678901",
            },
          ],
        },
        cycle: "2026-6",
        cycleId: "ciclo-2026-6",
      }),
    );

    assert.match(markup, /<button[^>]*disabled=""[^>]*>Ver moradores/);
    assert.match(markup, /desativada na configuração municipal/);
    assert.doesNotMatch(markup, /Nome que não pode vazar|12345678901/);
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

  test("apresenta ações de revisão no relatório sem misturar digitação de fichas", () => {
    const markup = renderToStaticMarkup(
      React.createElement(ConsolidatedReports, {
        initialReport: {
          data: {
            visitas: 2,
            generationId: "generation-rf026",
            generatedAt: "2026-12-10T12:00:00.000Z",
            templateVersion: "resumo-semanal-v1",
          },
        },
        aces: [{ id: "ace-1", nome: "Ana Silva" }],
        reviewer: "Gestor (simulado)",
        onGenerate: async () => ({}),
      }),
    );

    assert.match(markup, /Conferência e fechamento/);
    assert.doesNotMatch(markup, /Conferência e fechamento \(RF-026\)/);
    assert.match(markup, /Ação para este relatório/);
    assert.match(markup, /Devolver para correção/);
    assert.match(markup, /Aprovar e fechar relatório/);
    assert.doesNotMatch(markup, /Motivo da devolução/);
    assert.doesNotMatch(markup, /Histórico da conferência/);
    assert.doesNotMatch(markup, /generation-rf026|Rastreabilidade da geração/);
    assert.doesNotMatch(markup, /Digitar ficha preenchida em papel/);
  });
});
