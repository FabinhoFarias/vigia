import type { ApiUseCases } from "../modules/gestao/application/api-use-cases";
import type { ModuleDriverModes } from "../core/domain/module-driver-mode";
import { readModuleDriverModes } from "../server/module-driver-config";
import { MockOperationalReportRepository } from "../modules/gestao/adapters/mock/mock-operational-report-repository";
import { MockPropertyRepository } from "../modules/territorios/adapters/mock/mock-property-repository";
import { InMemoryLoginAttemptStore } from "../core/adapters/mock/in-memory-login-attempt-store";
import { MockIdentityProvider } from "../core/adapters/mock/mock-identity-provider";
import { InMemoryAceOperationsRepository } from "../modules/campo/adapters/mock/mock-ace-operations-repository";
import { MockWorkflowRepository } from "../modules/gestao/adapters/mock/mock-workflow-repository";
import { MockMunicipalCatalogRepository } from "../modules/estoque/adapters/mock/mock-municipal-catalog-repository";
import {
  AceOperationUseCases,
  MunicipalCatalogUseCases,
  WorkflowUseCases,
} from "../modules/gestao/application/municipal-operation-use-cases";
import { GetPropertyUseCase } from "../modules/territorios/application/get-property";
import { ListPropertiesUseCase } from "../modules/territorios/application/list-properties";
import { GetOperationalReportSnapshotUseCase } from "../modules/gestao/application/get-operational-report-snapshot";
import { IdentityUseCases } from "../core/application/use-cases/identity-use-cases";
import { ManageLoginAttemptsUseCase } from "../core/application/use-cases/manage-login-attempts";
import { ResolveReportPeriodUseCase } from "../modules/gestao/application/resolve-report-period";
import { MunicipalAccessPolicy } from "../core/application/use-cases/municipal-access-policy";
import {
  createMockDatabase,
  type InMemoryMockDatabase,
  type InMemoryMockDatabaseSeed,
} from "../database/mock/create-mock-database";
import type { AceOperationsSeed } from "../database/mock/data/ace-operations";
import type { WorkflowOperationsSeed } from "../modules/gestao/adapters/mock/mock-workflow-repository";
import { ModuleEntitlementGuard } from "../core/application/module-entitlement-guard";
import { RelationalMockModuleEntitlementReader } from "../core/adapters/mock/relational-module-entitlement-reader";
import { ConfiguredStockDeductionAdapter } from "../modules/campo/adapters/mock/configured-stock-deduction-adapter";
import type { StockDeductionPort } from "../modules/campo/application/stock-deduction-port";
import type { DomainEventBus } from "../core/application/domain-event-bus";
import { InMemoryDomainEventBus } from "../core/adapters/mock/in-memory-domain-event-bus";
import { EventPublishingStockDeductionAdapter } from "../modules/campo/adapters/mock/event-publishing-stock-deduction-adapter";
import { ResidentPrivacyOperations } from "../core/application/resident-privacy-operations";
import { RelationalMockResidentPrivacyRepository } from "../core/adapters/mock/relational-mock-resident-privacy-repository";
import { decryptSensitiveField } from "../core/adapters/security/field-cipher";
import { ScopedReadCache } from "../core/adapters/cache/scoped-read-cache";
import type {
  IntegrationMode,
  PlatformModuleCode,
} from "../core/domain/module-entitlement";
import type { ApiRouteServices, RouteUtilities } from "../http-contracts";
import { createIdentityRouteHelpers } from "../core/adapters/http/identity-route-helpers";
import { createTerritoryRouteHelpers } from "../modules/territorios";
import { createFieldRouteHelpers } from "../modules/campo";
import { createReportRouteHelpers } from "../modules/gestao";

/** Um driver fornece somente as portas que substitui para um módulo. */
export interface ModuleDriver {
  readonly module: PlatformModuleCode;
  createDependencies(): Partial<ApiUseCases>;
}

export interface ApiDependencyPlugin {
  readonly name: string;
  createDependencies(): Partial<ApiUseCases>;
}

export class ModuleDriverConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ModuleDriverConfigurationError";
  }
}

type HybridRuntimeGlobal = typeof globalThis & {
  __vigiaHybridApiRuntime?: unknown;
};

/** Compartilha apenas o container da API dentro do mesmo processo Node. */
export function createHybridApiRuntime<T>(factory: () => T): T {
  const runtimeGlobal = globalThis as HybridRuntimeGlobal;
  if (runtimeGlobal.__vigiaHybridApiRuntime === undefined)
    runtimeGlobal.__vigiaHybridApiRuntime = factory();
  return runtimeGlobal.__vigiaHybridApiRuntime as T;
}

const modulePorts: Record<PlatformModuleCode, readonly (keyof ApiUseCases)[]> =
  {
    TERRITORIOS: ["properties"],
    CAMPO: ["aceOperations"],
    ESTOQUE: ["inventoryOperations"],
    LABORATORIO: ["laboratoryOperations"],
    GESTAO: [
      "planningOperations",
      "sanitationOperations",
      "operationalReports",
      "resolveReportPeriod",
    ],
  };

/**
 * A implementação mock é a base de todas as capacidades. Drivers reais
 * substituem portas por módulo, sem compartilhar repositórios ou fazer joins.
 * Se dois módulos tentarem substituir a mesma porta, a composição falha
 * explicitamente até que o contrato seja dividido por domínio.
 */
export function composeHybridDependencies(
  mockDependencies: ApiUseCases,
  drivers: readonly ModuleDriver[],
  modes: ModuleDriverModes = readModuleDriverModes(),
): ApiUseCases {
  const driverByModule = new Map(
    drivers.map((driver) => [driver.module, driver]),
  );
  if (driverByModule.size !== drivers.length) {
    throw new ModuleDriverConfigurationError(
      "Há mais de um driver registrado para o mesmo módulo.",
    );
  }
  const composed: Partial<ApiUseCases> = { ...mockDependencies };
  const ownership = new Map<keyof ApiUseCases, PlatformModuleCode>();

  for (const [module, mode] of Object.entries(modes) as Array<
    [Lowercase<PlatformModuleCode>, "mock" | "real"]
  >) {
    if (mode === "mock") continue;
    const moduleCode = module.toLocaleUpperCase("pt-BR") as PlatformModuleCode;
    const driver = driverByModule.get(moduleCode);
    if (!driver) {
      throw new ModuleDriverConfigurationError(
        `O módulo ${moduleCode} está em modo real, mas não possui driver registrado.`,
      );
    }
    const dependencies = driver.createDependencies();
    const entries = Object.entries(dependencies) as Array<
      [keyof ApiUseCases, ApiUseCases[keyof ApiUseCases]]
    >;
    if (entries.length === 0) {
      throw new ModuleDriverConfigurationError(
        `O driver real do módulo ${moduleCode} não substituiu nenhuma porta.`,
      );
    }
    if (entries.some(([key]) => !modulePorts[moduleCode].includes(key))) {
      throw new ModuleDriverConfigurationError(
        `O driver ${moduleCode} tentou substituir uma porta que não pertence ao próprio módulo.`,
      );
    }
    for (const [key, value] of entries) {
      const currentOwner = ownership.get(key);
      if (currentOwner) {
        throw new ModuleDriverConfigurationError(
          `A porta ${String(key)} foi reivindicada por ${currentOwner} e ${moduleCode}. Divida o contrato antes de ativar os dois drivers.`,
        );
      }
      ownership.set(key, moduleCode);
      composed[key] = value as never;
    }
  }

  return composed as ApiUseCases;
}

/** Única composição para combinar plugins base, overrides e drivers modulares. */
export function composeHybridApiDependencies(
  plugins: readonly ApiDependencyPlugin[],
  overrides: Partial<ApiUseCases> = {},
  drivers: readonly ModuleDriver[] = [],
  modes?: ModuleDriverModes,
): ApiUseCases {
  const dependencies: Partial<ApiUseCases> = {};
  for (const plugin of plugins)
    Object.assign(dependencies, plugin.createDependencies());
  Object.assign(dependencies, overrides);

  const required: Array<keyof ApiUseCases> = [
    "properties",
    "identity",
    "loginAttempts",
    "operationalReports",
    "resolveReportPeriod",
    "municipalAccess",
    "municipalCatalog",
    "aceOperations",
    "workflowOperations",
  ];
  const missing = required.filter((key) => dependencies[key] === undefined);
  if (missing.length > 0) {
    throw new Error(
      `Plugins da API não forneceram dependências obrigatórias: ${missing.join(", ")}`,
    );
  }
  return composeHybridDependencies(dependencies as ApiUseCases, drivers, modes);
}

export type ApiDependencies = ApiUseCases;

export interface InMemoryDependenciesSeed {
  database?: InMemoryMockDatabaseSeed;
  ace?: AceOperationsSeed;
  workflow?: WorkflowOperationsSeed;
  moduleEntitlements?: Array<{
    municipalityId: string;
    moduleCode: PlatformModuleCode;
    active: boolean;
    integrationMode: IntegrationMode;
  }>;
}

export interface InMemoryDependencyOptions {
  /** Instância explícita para composição de drivers e testes de integração. */
  database?: InMemoryMockDatabase;
  stockDeduction?: StockDeductionPort;
  domainEventBus?: DomainEventBus;
}

/** Único composition root: seleciona adapters e cria um grafo de dependências isolado. */
export function createInMemoryDependencies(
  seed: InMemoryDependenciesSeed = {},
  options: InMemoryDependencyOptions = {},
): ApiUseCases {
  const database = options.database ?? createMockDatabase(seed.database);
  for (const entitlement of seed.moduleEntitlements ?? []) {
    const row = database.relational.findMany(
      "prefeitura_modulo",
      entitlement.municipalityId,
      { modulo_codigo: entitlement.moduleCode },
    )[0];
    if (row) {
      database.relational.update(
        "prefeitura_modulo",
        row.id,
        entitlement.municipalityId,
        {
          ativo: entitlement.active,
          modo_integracao: entitlement.integrationMode,
        },
      );
    }
  }
  const propertyRepository = new MockPropertyRepository(database);
  const identityProvider = new MockIdentityProvider(database);
  const domainEventBus = options.domainEventBus ?? new InMemoryDomainEventBus();
  const readCache = new ScopedReadCache();
  for (const eventName of [
    "VisitRecorded",
    "SyncBatchCompleted",
    "SampleReportIssued",
    "StockAdjusted",
    "CyclePlanned",
    "MunicipalConfigUpdated",
    "Campo.DoseMinistrada",
  ]) {
    domainEventBus.subscribe(eventName, (event) => {
      const cycleId = String(
        event.payload.cycleId ?? event.payload.cicloId ?? "",
      );
      if (cycleId) readCache.invalidateTenantCycle(event.prefeituraId, cycleId);
      else readCache.invalidateTenant(event.prefeituraId);
    });
  }
  const stockDeduction = new EventPublishingStockDeductionAdapter(
    options.stockDeduction ?? new ConfiguredStockDeductionAdapter(database),
    domainEventBus,
  );
  const aceRepository = new InMemoryAceOperationsRepository(
    database,
    seed.ace,
    stockDeduction,
  );
  const workflowRepository = new MockWorkflowRepository(
    database,
    seed.workflow,
  );
  const catalog = new MunicipalCatalogUseCases(
    new MockMunicipalCatalogRepository(database),
  );

  const workflowUseCases = new WorkflowUseCases(workflowRepository);

  return {
    readCache,
    domainEventBus,
    moduleEntitlementGuard: new ModuleEntitlementGuard(
      new RelationalMockModuleEntitlementReader(database),
    ),
    properties: {
      get: new GetPropertyUseCase(propertyRepository),
      list: new ListPropertiesUseCase(propertyRepository),
    },
    identity: new IdentityUseCases(identityProvider),
    loginAttempts: new ManageLoginAttemptsUseCase(
      new InMemoryLoginAttemptStore(),
    ),
    operationalReports: new GetOperationalReportSnapshotUseCase(
      new MockOperationalReportRepository(propertyRepository, aceRepository),
    ),
    resolveReportPeriod: new ResolveReportPeriodUseCase(),
    municipalAccess: new MunicipalAccessPolicy(
      catalog.secretaryForUnit.bind(catalog),
    ),
    municipalCatalog: catalog,
    aceOperations: new AceOperationUseCases(aceRepository),
    workflowOperations: workflowUseCases,
    planningOperations: workflowUseCases,
    laboratoryOperations: workflowUseCases,
    inventoryOperations: workflowUseCases,
    sanitationOperations: workflowUseCases,
    residentPrivacyOperations: new ResidentPrivacyOperations(
      new RelationalMockResidentPrivacyRepository(database),
      decryptSensitiveField,
    ),
  };
}

export function createMockApiDependencies(seed: InMemoryDependenciesSeed = {}) {
  return createInMemoryDependencies(seed);
}

export const mockApiPlugin: ApiDependencyPlugin = {
  name: "mock-in-memory",
  createDependencies: () => createInMemoryDependencies(),
};

/** Mantém a API de composição existente, mas cada chamada recebe estado próprio. */
export function composeMockApi(): ApiUseCases {
  return composeHybridApiDependencies([mockApiPlugin]);
}

export function createApiRouteServices(
  dependencies: ApiUseCases,
  utilities: RouteUtilities,
): ApiRouteServices {
  const {
    properties: propertyQueries,
    identity,
    loginAttempts,
    municipalAccess,
    municipalCatalog,
  } = dependencies;
  const catalogData = {
    get usuarios() {
      return municipalCatalog.users();
    },
    get territorios() {
      return municipalCatalog.territories();
    },
    get ciclos() {
      return municipalCatalog.cycles();
    },
    get amostras() {
      return municipalCatalog.samples();
    },
    get estoque() {
      return municipalCatalog.stock();
    },
  };
  const identityHelpers = createIdentityRouteHelpers(
    identity,
    loginAttempts,
    municipalAccess,
  );
  const base = {
    ...dependencies,
    ...utilities,
    ...identityHelpers,
    propertyQueries,
    catalogData,
    planningOperations:
      dependencies.planningOperations ?? dependencies.workflowOperations,
    laboratoryOperations:
      dependencies.laboratoryOperations ?? dependencies.workflowOperations,
    inventoryOperations:
      dependencies.inventoryOperations ?? dependencies.workflowOperations,
    sanitationOperations:
      dependencies.sanitationOperations ?? dependencies.workflowOperations,
  };
  const reports = createReportRouteHelpers(base);
  const territories = createTerritoryRouteHelpers(base);
  const fields = createFieldRouteHelpers({
    ...base,
    ...reports,
    ...territories,
  });
  return {
    ...base,
    ...reports,
    ...territories,
    ...fields,
  };
}
