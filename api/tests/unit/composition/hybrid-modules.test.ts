import assert from "node:assert/strict";
import { test } from "node:test";
import type { ApiUseCases } from "../../../hosts/api-use-cases";
import {
  composeHybridApiDependencies,
  composeHybridDependencies,
  createRuntimeApiPlugins,
  createRuntimeModuleDrivers,
  ModuleDriverConfigurationError,
  PersistedAssignmentAccess,
  RuntimeIdentityProvider,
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
import { InMemoryAttachmentStorageAdapter } from "../../../modules/campo/adapters/mock/in-memory-attachment-storage-adapter";
import type {
  AttachmentStoragePort,
  ExternalAttachmentReference,
} from "../../../modules/campo/application/attachment-storage-port";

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
  taskOperations: { name: "mock-tasks" },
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

test("escopo institucional persistido bloqueia município e atribuição de outro tenant", () => {
  const access = new PersistedAssignmentAccess();
  const principal = {
    id: "user-a",
    municipalityId: "tenant-a",
    role: "GESTOR",
    secretariaIds: ["secretaria-a"],
    unidadeIds: ["unidade-a"],
  };
  assert.equal(
    access.allowsResource(principal, {
      municipalityId: "tenant-a",
      secretariaId: "secretaria-a",
      unidadeId: "unidade-a",
    }),
    true,
  );
  assert.equal(
    access.allowsResource(principal, {
      municipalityId: "tenant-b",
      secretariaId: "secretaria-a",
      unidadeId: "unidade-a",
    }),
    false,
  );
  assert.equal(
    access.allowsResource(principal, {
      municipalityId: "tenant-a",
      secretariaId: "secretaria-b",
      unidadeId: "unidade-a",
    }),
    false,
  );
  assert.equal(
    access.allowsUser(principal, {
      id: "user-b",
      municipalityId: "tenant-b",
      secretariaId: "secretaria-a",
      unidadeIds: ["unidade-a"],
    }),
    false,
  );
  assert.equal(
    access.allowsUser(principal, {
      id: "user-b",
      municipalityId: "tenant-a",
      secretariaId: "secretaria-a",
      unidadeIds: ["unidade-b"],
    }),
    false,
  );
});

test("JWT real emite, valida e revoga sessão institucional sem autenticação demo", async () => {
  const identity = new RuntimeIdentityProvider(
    "test-runtime-jwt-secret-with-32-bytes-minimum",
  );
  const principal = {
    id: "user-a",
    email: "user-a@example.invalid",
    role: "GESTOR",
    platformId: "platform-a",
    municipalityId: "tenant-a",
    secretariaIds: ["secretaria-a"],
    unidadeIds: ["unidade-a"],
    clientType: "WEB" as const,
    scopes: ["reports:read"],
    authType: "LOCAL" as const,
    authVersion: 1,
  };
  const session = await identity.issueSession(principal);
  assert.equal(
    (await identity.verifyAccessToken(session.accessToken))?.id,
    principal.id,
  );
  assert.equal(
    await identity.authenticateDemoUser({
      email: principal.email,
      password: "unused-test-password",
      role: principal.role,
      clientType: "WEB",
    }),
    null,
  );
  assert.equal(await identity.revokeAccessToken(session.accessToken), true);
  assert.equal(await identity.verifyAccessToken(session.accessToken), null);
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
      API_DEMO_MODE: "false",
      POSTGRES_PRISMA_URL: "configured",
      MODULE_MODE_TERRITORIOS: "real",
      MODULE_MODE_CAMPO: "real",
      MODULE_MODE_ESTOQUE: "real",
      MODULE_MODE_LABORATORIO: "real",
      MODULE_MODE_GESTAO: "real",
    }),
    {
      territorios: "real",
      campo: "real",
      estoque: "real",
      laboratorio: "real",
      gestao: "real",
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

test("módulo real incompleto falha em vez de misturar portas Prisma e mock", () => {
  assert.throws(
    () =>
      composeHybridDependencies(
        emptyUseCases,
        [
          {
            module: "CAMPO",
            createDependencies: () => ({ aceOperations: {} }) as never,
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
    /não implementou todas as portas: syncOperations, attachmentStorage/,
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

test("modo real rejeita driver parcial em vez de completar portas com mocks", () => {
  assert.throws(
    () =>
      composeHybridDependencies(
        emptyUseCases,
        [
          {
            module: "CAMPO",
            createDependencies: () =>
              ({ aceOperations: emptyAceOperations }) as never,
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
    /não implementou todas as portas: syncOperations, attachmentStorage/,
  );
});

test("composição só marca os cinco módulos como real com todas as portas substituídas", () => {
  const ports = {
    TERRITORIOS: {
      properties: { source: "prisma" },
      territoryReader: { source: "prisma" },
    },
    CAMPO: {
      aceOperations: { source: "prisma" },
      syncOperations: { source: "prisma" },
      attachmentStorage: { source: "durable" },
    },
    ESTOQUE: {
      inventoryOperations: { source: "prisma" },
      stockProductReader: { source: "prisma" },
    },
    LABORATORIO: {
      laboratoryOperations: { source: "prisma" },
      sampleReader: { source: "prisma" },
    },
    GESTAO: {
      planningOperations: { source: "prisma" },
      sanitationOperations: { source: "prisma" },
      operationalReports: { source: "prisma" },
      resolveReportPeriod: { source: "domain" },
      planningCycleReader: { source: "prisma" },
      taskOperations: { source: "prisma" },
    },
  } as const;
  const modes = {
    territorios: "real",
    campo: "real",
    estoque: "real",
    laboratorio: "real",
    gestao: "real",
  } as const;
  const dependencies = composeHybridDependencies(
    emptyUseCases,
    (Object.entries(ports) as Array<[keyof typeof ports, object]>).map(
      ([module, dependencies]) => ({
        module,
        createDependencies: () => dependencies as never,
      }),
    ),
    modes,
  );

  for (const modulePorts of Object.values(ports))
    for (const [port, driver] of Object.entries(modulePorts))
      assert.equal(dependencies[port as keyof ApiUseCases], driver);
});

test("runtime PostgreSQL registra as cinco factories Prisma e todas as portas", () => {
  const runtimeEnvironment = {
    NODE_ENV: "production",
    API_DEMO_MODE: "false",
    POSTGRES_PRISMA_URL: "configured",
    MODULE_MODE_TERRITORIOS: "real",
    MODULE_MODE_CAMPO: "real",
    MODULE_MODE_ESTOQUE: "real",
    MODULE_MODE_LABORATORIO: "real",
    MODULE_MODE_GESTAO: "real",
  } as const;
  const drivers = createRuntimeModuleDrivers(runtimeEnvironment);
  assert.deepEqual(
    createRuntimeApiPlugins(runtimeEnvironment).map((plugin) => plugin.name),
    ["postgres-runtime-core"],
  );
  assert.deepEqual(
    drivers.map((driver) => driver.module),
    ["TERRITORIOS", "CAMPO", "ESTOQUE", "LABORATORIO", "GESTAO"],
  );
  const dependencies = composeHybridApiDependencies(
    createRuntimeApiPlugins(runtimeEnvironment),
    {},
    drivers,
    {
      territorios: "real",
      campo: "real",
      estoque: "real",
      laboratorio: "real",
      gestao: "real",
    },
  );
  for (const ports of [
    ["properties", "territoryReader"],
    ["aceOperations", "syncOperations", "attachmentStorage"],
    ["inventoryOperations", "stockProductReader"],
    ["laboratoryOperations", "sampleReader"],
    [
      "planningOperations",
      "sanitationOperations",
      "operationalReports",
      "resolveReportPeriod",
      "planningCycleReader",
      "taskOperations",
    ],
  ])
    for (const port of ports)
      assert.ok(
        dependencies[port as keyof ApiUseCases],
        `${port} está conectado`,
      );
});

test("runtime PostgreSQL sem demo falha fechado quando modos reais faltam", () => {
  assert.throws(
    () =>
      createRuntimeApiPlugins({
        NODE_ENV: "production",
        API_DEMO_MODE: "false",
        POSTGRES_PRISMA_URL: "configured",
        MODULE_MODE_TERRITORIOS: "real",
        MODULE_MODE_CAMPO: "mock",
        MODULE_MODE_ESTOQUE: "real",
        MODULE_MODE_LABORATORIO: "real",
        MODULE_MODE_GESTAO: "real",
      }),
    (error: unknown) =>
      error instanceof ModuleDriverConfigurationError &&
      error.message.includes("CAMPO"),
  );
  assert.throws(
    () =>
      createRuntimeApiPlugins({
        NODE_ENV: "production",
        POSTGRES_URL: "configured",
      }),
    ModuleDriverConfigurationError,
  );
});

test("PostgreSQL sem demo falha se a composição serverless omitir driver real", () => {
  const runtimeEnvironment = {
    NODE_ENV: "production",
    API_DEMO_MODE: "false",
    POSTGRES_URL: "configured",
    MODULE_MODE_TERRITORIOS: "real",
    MODULE_MODE_CAMPO: "real",
    MODULE_MODE_ESTOQUE: "real",
    MODULE_MODE_LABORATORIO: "real",
    MODULE_MODE_GESTAO: "real",
  } as const;
  const drivers = createRuntimeModuleDrivers(runtimeEnvironment).filter(
    (driver) => driver.module !== "LABORATORIO",
  );
  assert.throws(
    () =>
      composeHybridApiDependencies(
        createRuntimeApiPlugins(runtimeEnvironment),
        {},
        drivers,
        {
          territorios: "real",
          campo: "real",
          estoque: "real",
          laboratorio: "real",
          gestao: "real",
        },
      ),
    ModuleDriverConfigurationError,
  );
});

test("ExternalAttachmentReference mantém apenas referência e metadados", async () => {
  const storage: AttachmentStoragePort = new InMemoryAttachmentStorageAdapter();
  const input: ExternalAttachmentReference = {
    municipalityId: "prefeitura-1",
    visitId: "visita-1",
    storageKey: "evidencias/foto-1",
    mimeType: "image/jpeg",
    checksumSha256: "a".repeat(64),
  };
  const saved = await storage.registerExternalReference(input, "actor-1");

  assert.deepEqual(saved, input);
  assert.equal("bytes" in saved, false);
  assert.equal("contentBase64" in saved, false);
  assert.equal("conteudoBase64" in saved, false);
  assert.equal("store" in storage, false);
  assert.equal("resolveUrl" in storage, false);
  assert.deepEqual(
    await storage.getReference(input.municipalityId, input.storageKey),
    input,
  );
  await storage.revokeReference(input.municipalityId, input.storageKey);
  assert.equal(
    await storage.getReference(input.municipalityId, input.storageKey),
    null,
  );
});

test("runtime sem banco não registra drivers Prisma", () => {
  assert.deepEqual(
    createRuntimeModuleDrivers({ NODE_ENV: "test", API_DEMO_MODE: "false" }),
    [],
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
  const syncOperations = { source: "driver" };
  const attachmentStorage = { source: "driver" };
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
          ({
            aceOperations: driverOperations,
            syncOperations,
            attachmentStorage,
          }) as never,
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

test("driver Campo conecta repositórios de ACE, sync e referências externas", () => {
  const aceOperationsRepository = {};
  const syncOperations = {};
  const attachmentStorage = {};
  const driver = createCampoModuleDriver({
    aceOperationsRepository: aceOperationsRepository as never,
    syncOperations: syncOperations as never,
    attachmentStorage: attachmentStorage as never,
    transaction: {
      execute: async (operation) => operation(),
      executeForTenant: async (_municipalityId, operation) => operation(),
    },
  });

  const dependencies = driver.createDependencies();
  assert.equal(driver.module, "CAMPO");
  assert.ok(dependencies.aceOperations);
  assert.equal(dependencies.syncOperations, syncOperations);
  assert.equal(dependencies.attachmentStorage, attachmentStorage);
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
        createDependencies: () =>
          ({
            aceOperations: campoReal,
            syncOperations: { source: "real" },
            attachmentStorage: { source: "durable" },
          }) as never,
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
