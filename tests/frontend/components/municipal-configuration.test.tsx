import assert from "node:assert/strict";
import { describe, test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MunicipalConfiguration } from "@/components/administracao/municipal-configuration";
import type { MunicipalWorkSchedule } from "@/app/(dashboard)/configuracao-municipal/actions";

const schedule: MunicipalWorkSchedule = {
  exibirDadosMoradorParaAce: true,
  mascararCpfParaAce: true,
  horarioInicio: "07:00",
  horarioFim: "17:00",
  diasPermitidos: ["SEG", "TER", "QUA", "QUI", "SEX"],
  fusoHorario: "America/Recife",
  vigenciaAtiva: true,
  excecoesAceIds: [],
};

describe("configuração municipal do expediente do ACE", () => {
  test("apresenta horários atuais, fuso, dias e atalhos de demonstração", () => {
    const markup = renderToStaticMarkup(
      React.createElement(MunicipalConfiguration, {
        apiData: {
          municipalityId: "lagoa-de-itaenga",
          municipio: "Lagoa de Itaenga",
          ibgeCode: "2608503",
          state: "PE",
          status: "ATIVO",
          secretariats: [],
          units: [],
          modules: [],
          branding: {
            shortName: "Lagoa de Itaenga",
            primaryColor: "#006b4f",
            secondaryColor: "#dbeafe",
            logoLabel: "Prefeitura",
          },
          parameters: {
            cycleDays: 60,
            strategicInspectionDays: 15,
            defaultZone: "Urbana",
            epidemiologicalWeekStart: "Domingo",
          },
          catalogs: [],
          territoryCount: 0,
          productCount: 0,
          residentPrivacy: schedule,
        },
        updateWorkScheduleAction: async (configuration) => ({
          ok: true,
          configuration,
        }),
      }),
    );

    assert.match(markup, /Expediente de campo por prefeitura/);
    assert.match(markup, /Lagoa de Itaenga/);
    assert.match(markup, /value="07:00"/);
    assert.match(markup, /value="17:00"/);
    assert.match(markup, /America\/Recife/);
    assert.match(markup, /Dias permitidos/);
    assert.match(markup, /Permitir consulta dos dados do morador pelo ACE/);
    assert.match(markup, /O envio de visitas segue as regras próprias/);
    assert.match(markup, /Salvar expediente/);
    assert.match(markup, /Aplicar expediente de demonstração/);
    assert.match(markup, /Restaurar 07:00/);
  });

  test("na fonte PostgreSQL deixa somente a política persistida disponível para edição", () => {
    const markup = renderToStaticMarkup(
      React.createElement(MunicipalConfiguration, {
        apiData: {
          origem: "POSTGRESQL_PRISMA",
          municipalityId: "vigia-teste",
          municipio: "Prefeitura de Teste",
          ibgeCode: "",
          state: "Não informado",
          status: "ATIVO",
          secretariats: [],
          units: [],
          modules: [],
          branding: {
            shortName: "Prefeitura de Teste",
            primaryColor: "#006B4F",
            secondaryColor: "#FFFFFF",
            logoLabel: "Identidade visual da Prefeitura de Teste",
          },
          parameters: null,
          catalogs: [],
          territoryCount: 0,
          productCount: 0,
          residentPrivacy: schedule,
        },
        updateWorkScheduleAction: async (configuration) => ({
          ok: true,
          configuration,
        }),
      }),
    );

    assert.match(markup, /lidos do PostgreSQL/);
    assert.doesNotMatch(markup, /Parâmetros municipais/);
    assert.match(markup, /disabled/);
    assert.match(markup, /Salvar expediente/);
  });
});
