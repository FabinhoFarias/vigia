import assert from "node:assert/strict";
import { test } from "node:test";
import type { ApiUseCases } from "../../../hosts/api-use-cases";
import {
  composeHybridApiDependencies,
  composeHybridDependencies,
  ModuleDriverConfigurationError,
} from "../../../hosts/hybrid-composition";
import {
  readModuleDriverModes,
  shouldUsePrismaInstitutionalIdentityStore,
} from "../../../server/module-driver-config";
import { InMemoryDomainEventBus } from "../../../core/adapters/mock/in-memory-domain-event-bus";
import { EventPublishingStockDeductionAdapter } from "../../../modules/campo/adapters/mock/event-publishing-stock-deduction-adapter";
import { aggregateVisitData } from "../../../modules/gestao/application/aggregate-report-data";
import { calculateCoverage } from "../../../modules/territorios/application/calculate-coverage";
import { createCampoModuleDriver } from "../../../hosts/campo-module-driver";
import type { CampoModuleOverrides } from "../../../modules/campo";

const emptyUseCases = {
  properties: {},
  identity: {},
  loginAttempts: {},
  operationalReports: {},
  resolveReportPeriod: {},
  municipalAccess: {},
  organizationDirectory: {},
  territoryReader: {},
  planningCycleReader: {},
  stockProductReader: {},
  sampleReader: {},
  aceOperations: { name: "mock-campo" },
  attachmentStorage: {},
  syncOperations: { name: "mock-sync" },
  planningOperations: { name: "mock-planning" },
  laboratoryOperations: { name: "mock-laboratory" },
  inventoryOperations: { name: "mock-stock" },
  sanitationOperations: { name: "mock-sanitation" },
} as unknown as ApiUseCases;
const emptyAceOperations = {} as unknown as ApiUseCases["aceOperations"];

test("login institucional usa Prisma com as URLs nativas do Supabase", () => {
  for (const key of [
    "POSTGRES_PRISMA_URL",
    "POSTGRES_URL",
    "POSTGRES_URL_NON_POOLING",
  ] as const) {
    assert.equal(
      shouldUsePrismaInstitutionalIdentityStore({
        NODE_ENV: "production",
        [key]: "configured",
      }),
      true,
      `${key} deve ativar o adapter Prisma institucional`,
    );
  }
  assert.equal(
    shouldUsePrismaInstitutionalIdentityStore({
      NODE_ENV: "test",
      POSTGRES_URL: "configured",
    }),
    false,
  );
  assert.equal(
    shouldUsePrismaInstitutionalIdentityStore({
      NODE_ENV: "production",
      E2E_LOCAL_TESTS: "true",
      POSTGRES_URL: "configured",
    }),
    false,
  );
});

test("modo mock é automático sem URL e drivers reais exigem uma URL", () => {
  assert.deepEqual(readModuleDriverModes({ NODE_ENV: "test" }), {
    territorios: "mock",
    campo: "mock",
    estoque: "mock",
    laboratorio: "mock",
    gestao: "mock",
  });
  assert.deepEqual(readModuleDriverModes({ NODE_ENV: "development" }), {
    territorios: "mock",
    campo: "mock",
    estoque: "mock",
    laboratorio: "mock",
    gestao: "mock",
  });
  assert.deepEqual(
    readModuleDriverModes({ NODE_ENV: "development", API_DEMO_MODE: "true" }),
    {
      territorios: "mock",
      campo: "mock",
      estoque: "mock",
      laboratorio: "mock",
      gestao: "mock",
    },
  );
  assert.deepEqual(
    readModuleDriverModes({
      NODE_ENV: "production",
      MODULE_MODE_TERRITORIOS: "real",
      MODULE_MODE_CAMPO: "mock",
      MODULE_MODE_ESTOQUE: "real",
      MODULE_MODE_LABORATORIO: "real",
      MODULE_MODE_GESTAO: "real",
    }),
    {
      territorios: "mock",
      campo: "mock",
      estoque: "mock",
      laboratorio: "mock",
      gestao: "mock",
    },
  );
  assert.deepEqual(
    readModuleDriverModes({
      NODE_ENV: "production",
      API_DEMO_MODE: "true",
    }),
    {
      territorios: "mock",
      campo: "mock",
      estoque: "mock",
      laboratorio: "mock",
      gestao: "mock",
    },
  );
  assert.deepEqual(readModuleDriverModes({ NODE_ENV: "production" }), {
    territorios: "mock",
    campo: "mock",
    estoque: "mock",
    laboratorio: "mock",
    gestao: "mock",
  });
  assert.equal(
    readModuleDriverModes({
      NODE_ENV: "test",
      MODULE_MODE_CAMPO: "REAL",
      POSTGRES_URL: "postgresql://example:example@localhost:5432/example",
    }).campo,
    "real",
  );
});

test("configuração de modo inválida falha sem selecionar adapter silenciosamente", () => {
  assert.throws(
    () =>
      readModuleDriverModes({
        NODE_ENV: "test",
        MODULE_MODE_ESTOQUE: "postgres",
      }),
    /MODULE_MODE_ESTOQUE deve ser mock ou real/,
  );
});

test("Campo real e Estoque real substituem portas distintas sem trocar Laboratório mockado", () => {
  const campoReal = { name: "campo-real" };
  const estoqueReal = { name: "estoque-real" };
  const dependencies = composeHybridDependencies(
    emptyUseCases,
    [
      {
        module: "CAMPO",
        createDependencies: () => ({ aceOperations: campoReal }) as never,
      },
      {
        module: "ESTOQUE",
        createDependencies: () =>
          ({ inventoryOperations: estoqueReal }) as never,
      },
    ],
    {
      territorios: "mock",
      campo: "real",
      estoque: "real",
      laboratorio: "mock",
      gestao: "mock",
    },
  );
  assert.equal(dependencies.aceOperations, campoReal);
  assert.equal(dependencies.inventoryOperations, estoqueReal);
  assert.equal(
    dependencies.laboratoryOperations,
    emptyUseCases.laboratoryOperations,
  );
  assert.equal(
    dependencies.planningOperations,
    emptyUseCases.planningOperations,
  );
});

test("modo real sem driver é recusado e não aceita drivers duplicados", () => {
  const modes = {
    territorios: "mock",
    campo: "real",
    estoque: "real",
    laboratorio: "mock",
    gestao: "mock",
  } as const;
  assert.throws(
    () => composeHybridDependencies(emptyUseCases, [], modes),
    ModuleDriverConfigurationError,
  );
  assert.throws(
    () =>
      composeHybridDependencies(
        emptyUseCases,
        [
          {
            module: "CAMPO",
            createDependencies: () => ({ aceOperations: emptyAceOperations }),
          },
          {
            module: "CAMPO",
            createDependencies: () => ({ aceOperations: emptyAceOperations }),
          },
        ],
        { ...modes, estoque: "mock" },
      ),
    /mais de um driver registrado para o mesmo módulo/,
  );
});

test("driver não pode substituir portas de outro módulo", () => {
  assert.throws(
    () =>
      composeHybridDependencies(
        emptyUseCases,
        [
          {
            module: "CAMPO",
            createDependencies: () =>
              ({
                aceOperations: emptyAceOperations,
                inventoryOperations: {},
              }) as never,
          },
        ],
        {
          territorios: "mock",
          campo: "real",
          estoque: "mock",
          laboratorio: "mock",
          gestao: "mock",
        },
      ),
    /porta que não pertence ao próprio módulo/,
  );
});

test("composition root applies plugins, overrides, then real module drivers", () => {
  const pluginOperations = { source: "plugin" };
  const overrideOperations = { source: "override" };
  const driverOperations = { source: "driver" };
  const modes = {
    territorios: "mock",
    campo: "real",
    estoque: "mock",
    laboratorio: "mock",
    gestao: "mock",
  } as const;
  const result = composeHybridApiDependencies(
    [
      {
        name: "base",
        createDependencies: () =>
          ({ ...emptyUseCases, aceOperations: pluginOperations }) as never,
      },
    ],
    { aceOperations: overrideOperations } as never,
    [
      {
        module: "CAMPO",
        createDependencies: () =>
          ({ aceOperations: driverOperations }) as never,
      },
    ],
    modes,
  );

  assert.equal(result.aceOperations, driverOperations);
});

test("composition root rejects plugins that omit required application ports", () => {
  assert.throws(
    () =>
      composeHybridApiDependencies([
        { name: "incomplete", createDependencies: () => ({}) },
      ]),
    /dependências obrigatórias/,
  );
});

test("driver registrado em modo mock não é instanciado nem substitui o mock", () => {
  let created = false;
  const dependencies = composeHybridDependencies(
    emptyUseCases,
    [
      {
        module: "CAMPO",
        createDependencies: () => {
          created = true;
          return { aceOperations: {} } as never;
        },
      },
    ],
    {
      territorios: "mock",
      campo: "mock",
      estoque: "mock",
      laboratorio: "mock",
      gestao: "mock",
    },
  );
  assert.equal(created, false);
  assert.equal(dependencies.aceOperations, emptyUseCases.aceOperations);
});

test("contrato CampoModuleOverrides é adaptado para a porta de aplicação do host", () => {
  const visitWriter = {
    create: async () => ({ created: true, visitId: "v1" }),
  };
  const aceOperationsRepository = {};
  const stockDeductionPort = { registrarDose: async () => undefined };
  const syncOperationRepository = {};
  const overrides: CampoModuleOverrides = {
    visitWriter,
    aceOperationsRepository: aceOperationsRepository as never,
    stockDeductionPort,
    syncOperationRepository: syncOperationRepository as never,
  };
  const aceOperations = { ...emptyAceOperations, source: "campo-real" };
  const driver = createCampoModuleDriver(overrides, (received) => {
    assert.equal(received, overrides);
    return aceOperations as never;
  });

  assert.equal(driver.module, "CAMPO");
  assert.deepEqual(driver.createDependencies(), {
    aceOperations,
    syncOperations: syncOperationRepository,
  });
});

test("Campo encaminha abatimento por porta e publica evento com UUID idempotente", async () => {
  const eventBus = new InMemoryDomainEventBus();
  const received: unknown[] = [];
  const deductions: unknown[] = [];
  eventBus.subscribe("Campo.DoseMinistrada", (event) => {
    received.push(event);
  });
  const adapter = new EventPublishingStockDeductionAdapter(
    {
      registrarDose: async (dose) => {
        deductions.push(dose);
      },
    },
    eventBus,
  );
  const dose = {
    prefeituraId: "prefeitura-1",
    plataformaId: "plataforma-1",
    operationUuid: "op-visit-1:dose:A1",
    visitaId: "visita-1",
    imovelId: "imovel-1",
    responsavelId: "ace-1",
    insumoCodigo: "larvicida-x",
    unidadeMedida: "DOSE",
    quantidadeDoses: 2,
    ocorridoEm: "2026-12-13T12:00:00.000Z",
  };

  await adapter.registrarDose(dose);
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(deductions, [dose]);
  assert.equal(received.length, 1);
  assert.equal(
    (received[0] as { eventId: string }).eventId,
    dose.operationUuid,
  );
  assert.equal(
    (received[0] as { prefeituraId: string }).prefeituraId,
    dose.prefeituraId,
  );
});

test("agregações de relatório e cobertura são determinísticas e contam imóveis únicos", () => {
  const visits = [
    {
      acesso: "REALIZADO" as const,
      imovelId: "imovel-1",
      dataAtividade: "2026-12-12",
      formulario: {
        depositos: { A1: 2 },
        quantidadeTubitos: 1,
        imovelTratado: true,
      },
    },
    {
      acesso: "RECUSA" as const,
      imovelId: "imovel-1",
      dataAtividade: "2026-12-12",
      formulario: { depositos: { A1: 1 } },
    },
  ];
  const totals = aggregateVisitData(visits);
  assert.equal(totals.visits, 2);
  assert.equal(totals.distinctProperties, 1);
  assert.equal(totals.inspectedDeposits, 3);
  assert.equal(totals.samples, 1);
  assert.equal(totals.visitsByDate[0]?.refusals, 1);
  assert.deepEqual(
    calculateCoverage(["imovel-1", "imovel-1", "imovel-2"], ["imovel-1"]),
    {
      total: 2,
      visited: 1,
      pending: 1,
      percentage: 50,
    },
  );
});

test("Campo real preserva as portas mockadas dos outros módulos", () => {
  const mocks = {
    ...emptyUseCases,
    inventoryOperations: {},
    laboratoryOperations: {},
    planningOperations: {},
    sanitationOperations: {},
  } as ApiUseCases;
  const campoReal = { ...mocks.aceOperations, visits: async () => [] };
  const dependencies = composeHybridDependencies(
    mocks,
    [
      {
        module: "CAMPO",
        createDependencies: () => ({ aceOperations: campoReal }),
      },
    ],
    readModuleDriverModes({
      NODE_ENV: "test",
      MODULE_MODE_CAMPO: "real",
      DATABASE_URL: "postgresql://example:example@localhost:5432/example",
    }),
  );

  assert.equal(dependencies.aceOperations, campoReal);
  for (const port of [
    "properties",
    "inventoryOperations",
    "laboratoryOperations",
    "planningOperations",
    "sanitationOperations",
    "operationalReports",
  ] as const) {
    assert.equal(dependencies[port], mocks[port]);
  }
});
