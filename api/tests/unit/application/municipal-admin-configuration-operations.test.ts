import assert from "node:assert/strict";
import { test } from "node:test";
import { MunicipalAdminConfigurationOperations } from "../../../core/application/municipal-admin-configuration-operations";
import type { MunicipalResidentPrivacyConfiguration } from "../../../core/domain/privacy/resident-privacy-policy";
import type { MunicipalAdminConfigurationWriteModel } from "../../../core/application/ports/municipal-admin-configuration-reader";

const configuration: MunicipalAdminConfigurationWriteModel = {
  municipio: "Prefeitura de Teste",
  secretariats: [{ id: "secretaria-1", name: "Saúde", active: true }],
  units: [
    {
      id: "unidade-1",
      name: "Vigilância",
      type: "ADMINISTRATIVA",
      active: true,
      secretariaId: "secretaria-1",
    },
  ],
  modules: [{ id: "modulo-1", enabled: true }],
  branding: { shortName: "Prefeitura de Teste", primaryColor: "#006B4F" },
  parameters: {
    cycleDays: 60,
    strategicInspectionDays: 15,
    defaultZone: "Urbana",
    epidemiologicalWeekStart: "Domingo",
  },
};

const privacy: MunicipalResidentPrivacyConfiguration = {
  exibirDadosMoradorParaAce: true,
  mascararCpfParaAce: true,
  horarioInicio: "07:00",
  horarioFim: "17:00",
  diasPermitidos: ["SEG", "TER", "QUA", "QUI", "SEX"],
  fusoHorario: "America/Recife",
  vigenciaAtiva: true,
  excecoesAceIds: [],
};

test("grava dados municipais e política de privacidade no mesmo escopo transacional", async () => {
  const events: string[] = [];
  const operations = new MunicipalAdminConfigurationOperations(
    {
      save: async (municipalityId, actor, input) => {
        events.push(`save:${municipalityId}:${actor.id}:${input.municipio}`);
      },
    },
    {
      updateConfiguration: async (
        municipalityId: string,
        input: MunicipalResidentPrivacyConfiguration,
        actorId?: string,
      ) => {
        events.push(
          `privacy:${municipalityId}:${actorId}:${input.horarioInicio}`,
        );
        return input;
      },
    } as never,
    {
      execute: async (operation) => operation(),
      executeForTenant: async (municipalityId, operation) => {
        events.push(`begin:${municipalityId}`);
        const result = await operation();
        events.push(`commit:${municipalityId}`);
        return result;
      },
    },
  );

  await operations.update(
    "tenant-a",
    { id: "admin-1", isPlatformAdmin: true },
    { ...configuration, residentPrivacy: privacy },
  );

  assert.deepEqual(events, [
    "begin:tenant-a",
    "save:tenant-a:admin-1:Prefeitura de Teste",
    "privacy:tenant-a:admin-1:07:00",
    "commit:tenant-a",
  ]);
});

test("grava as demais configurações sem exigir política de moradores cadastrada", async () => {
  const events: string[] = [];
  const operations = new MunicipalAdminConfigurationOperations(
    {
      save: async (_municipalityId, _actor, input) => {
        events.push(`save:${input.municipio}`);
      },
    },
    {
      updateConfiguration: async () => {
        events.push("privacy");
        return null;
      },
    } as never,
    {
      execute: async (operation) => operation(),
      executeForTenant: async (_municipalityId, operation) => operation(),
    },
  );

  await operations.update(
    "tenant-a",
    { id: "admin-1", isPlatformAdmin: true },
    configuration,
  );

  assert.deepEqual(events, ["save:Prefeitura de Teste"]);
});

test("aborta a gravação composta quando a política não pode ser persistida", async () => {
  let committed = false;
  const operations = new MunicipalAdminConfigurationOperations(
    { save: async () => undefined },
    {
      updateConfiguration: async () => null,
    } as never,
    {
      execute: async (operation) => operation(),
      executeForTenant: async (_municipalityId, operation) => {
        const result = await operation();
        committed = true;
        return result;
      },
    },
  );

  await assert.rejects(
    operations.update(
      "tenant-a",
      { id: "admin-1", isPlatformAdmin: false },
      { ...configuration, residentPrivacy: privacy },
    ),
    { code: "PERSISTENCE_NOT_FOUND", statusCode: 404 },
  );
  assert.equal(committed, false);
});
