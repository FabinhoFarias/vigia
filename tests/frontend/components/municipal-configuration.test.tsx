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
          institutionalAppUrl: "https://prefeitura.exemplo.test",
        },
        updateWorkScheduleAction: async (configuration) => ({
          ok: true,
          configuration,
        }),
        updateMunicipalConfigurationAction: async () => ({
          ok: false,
          message: "teste",
        }),
        updateInstitutionalDomainAction: async (appUrl) => ({
          ok: true,
          appUrl,
        }),
        createInstitutionalEmailConfigurationAction: async (configuration) => ({
          ok: true,
          appUrl: configuration.appUrl,
        }),
      }),
    );

    assert.match(markup, /Expediente de campo por prefeitura/);
    assert.match(markup, /Lagoa de Itaenga/);
    assert.match(markup, /value="07:00"/);
    assert.match(markup, /value="17:00"/);
    assert.match(markup, /America\/Recife/);
    assert.match(
      markup,
      /Dias da semana em que o ACE pode consultar dados do morador/,
    );
    assert.match(markup, /Autorizar ACE a consultar nome e CPF dos moradores/);
    assert.match(markup, /Ocultar parte do CPF para o ACE/);
    assert.match(
      markup,
      /Depois deste horário a consulta de dados do morador é bloqueada/,
    );
    assert.match(markup, /O envio de visitas segue as regras próprias/);
    assert.match(markup, /Salvar expediente/);
    assert.match(markup, /Aplicar expediente de demonstração/);
    assert.match(markup, /Restaurar 07:00/);
    assert.match(markup, /Domínio de acesso institucional/);
    assert.match(markup, /https:\/\/prefeitura\.exemplo\.test/);
    assert.match(markup, /Salvar domínio/);
  });

  test("na fonte PostgreSQL deixa a configuração persistida pronta para edição e gravação", () => {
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
          residentPrivacy: null,
          institutionalAppUrl: "https://vigia-teste.example.test",
        },
        updateWorkScheduleAction: async (configuration) => ({
          ok: true,
          configuration,
        }),
        updateMunicipalConfigurationAction: async () => ({
          ok: false,
          message: "teste",
        }),
        updateInstitutionalDomainAction: async (appUrl) => ({
          ok: true,
          appUrl,
        }),
        createInstitutionalEmailConfigurationAction: async (configuration) => ({
          ok: true,
          appUrl: configuration.appUrl,
        }),
      }),
    );

    assert.match(markup, /gravados no PostgreSQL/);
    assert.doesNotMatch(markup, /Parâmetros municipais/);
    assert.match(markup, /Nome oficial da prefeitura/);
    assert.match(markup, /Nome curto da prefeitura/);
    assert.match(markup, /Cor principal da prefeitura/);
    assert.match(markup, /Serviços habilitados/);
    assert.match(markup, /Salvar configuração municipal/);
    const saveButtonOffset = markup.lastIndexOf(
      "Salvar configuração municipal",
    );
    assert.ok(saveButtonOffset >= 0);
    assert.doesNotMatch(
      markup.slice(saveButtonOffset - 400, saveButtonOffset),
      /disabled=""/,
    );
  });

  test("permite cadastrar domínio, marca e e-mail quando não há configuração institucional", () => {
    const markup = renderToStaticMarkup(
      React.createElement(MunicipalConfiguration, {
        apiData: {
          municipalityId: "vigia-teste",
          municipio: "Prefeitura de Teste",
          ibgeCode: null,
          state: null,
          status: "ATIVO",
          secretariats: [],
          units: [],
          modules: [],
          branding: null,
          parameters: null,
          catalogs: [],
          territoryCount: 0,
          productCount: 0,
          residentPrivacy: null,
          institutionalAppUrl: null,
        },
        updateWorkScheduleAction: async (configuration) => ({
          ok: true,
          configuration,
        }),
        updateMunicipalConfigurationAction: async () => ({
          ok: false,
          message: "teste",
        }),
        updateInstitutionalDomainAction: async (appUrl) => ({
          ok: true,
          appUrl,
        }),
        createInstitutionalEmailConfigurationAction: async (configuration) => ({
          ok: true,
          appUrl: configuration.appUrl,
        }),
      }),
    );
    assert.match(markup, /Nome do remetente/);
    assert.match(markup, /Endereço de e-mail do remetente/);
    assert.match(markup, /URL principal da instituição/);
    assert.match(markup, /Salvar configuração institucional/);
  });
});
