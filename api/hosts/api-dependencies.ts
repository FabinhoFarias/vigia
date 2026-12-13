import type { ApiUseCases } from "../modules/gestao/application/api-use-cases";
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
import { composeApiDependencies, type ApiPlugin } from "./api-plugin";
import {
  createMockDatabase,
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
import type {
  IntegrationMode,
  PlatformModuleCode,
} from "../core/domain/module-entitlement";

export type { ApiUseCases as ApiDependencies } from "../modules/gestao/application/api-use-cases";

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
  stockDeduction?: StockDeductionPort;
  domainEventBus?: DomainEventBus;
}

/** Único composition root: seleciona adapters e cria um grafo de dependências isolado. */
export function createInMemoryDependencies(
  seed: InMemoryDependenciesSeed = {},
  options: InMemoryDependencyOptions = {},
): ApiUseCases {
  const database = createMockDatabase(seed.database);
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
  };
}

export function createMockApiDependencies(seed: InMemoryDependenciesSeed = {}) {
  return createInMemoryDependencies(seed);
}

export const mockApiPlugin: ApiPlugin = {
  name: "mock-in-memory",
  createDependencies: () => createInMemoryDependencies(),
};

/** Mantém a API de composição existente, mas cada chamada recebe estado próprio. */
export function composeMockApi(): ApiUseCases {
  return composeApiDependencies([mockApiPlugin]);
}
