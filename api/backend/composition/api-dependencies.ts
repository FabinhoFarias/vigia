import type { ApiUseCases } from "../application/ports/inbound/api-use-cases";
import { MockOperationalReportRepository } from "../adapters/outbound/mock/mock-operational-report-repository";
import { MockPropertyRepository } from "../adapters/outbound/mock/mock-property-repository";
import { InMemoryLoginAttemptStore } from "../adapters/outbound/mock/in-memory-login-attempt-store";
import { MockIdentityProvider } from "../adapters/outbound/mock/mock-identity-provider";
import { InMemoryAceOperationsRepository } from "../adapters/outbound/mock/mock-ace-operations-repository";
import { MockWorkflowRepository } from "../adapters/outbound/mock/mock-workflow-repository";
import { MockMunicipalCatalogRepository } from "../adapters/outbound/mock/mock-municipal-catalog-repository";
import {
  AceOperationUseCases,
  MunicipalCatalogUseCases,
  WorkflowUseCases,
} from "../application/use-cases/municipal-operations";
import { GetPropertyUseCase } from "../application/use-cases/get-property";
import { ListPropertiesUseCase } from "../application/use-cases/list-properties";
import { GetOperationalReportSnapshotUseCase } from "../application/use-cases/get-operational-report-snapshot";
import { IdentityUseCases } from "../application/use-cases/identity-use-cases";
import { ManageLoginAttemptsUseCase } from "../application/use-cases/manage-login-attempts";
import { ResolveReportPeriodUseCase } from "../application/use-cases/resolve-report-period";
import { MunicipalAccessPolicy } from "../application/use-cases/municipal-access-policy";
import { composeApiDependencies, type ApiPlugin } from "./api-plugin";
import {
  createMockDatabase,
  type InMemoryMockDatabaseSeed,
} from "../../database/mock/create-mock-database";
import type { AceOperationsSeed } from "../../database/mock/data/ace-operations";
import type { WorkflowOperationsSeed } from "../adapters/outbound/mock/mock-workflow-repository";
import { ModuleEntitlementGuard } from "../../core/application/module-entitlement-guard";
import { RelationalMockModuleEntitlementReader } from "../../core/adapters/mock/relational-module-entitlement-reader";
import { ConfiguredStockDeductionAdapter } from "../../modules/campo/adapters/mock/configured-stock-deduction-adapter";
import type { StockDeductionPort } from "../../modules/campo/application/stock-deduction-port";
import type { DomainEventBus } from "../../core/application/domain-event-bus";
import { InMemoryDomainEventBus } from "../../core/adapters/mock/in-memory-domain-event-bus";
import { EventPublishingStockDeductionAdapter } from "../../modules/campo/adapters/mock/event-publishing-stock-deduction-adapter";
import type {
  IntegrationMode,
  PlatformModuleCode,
} from "../../core/domain/module-entitlement";

export type { ApiUseCases as ApiDependencies } from "../application/ports/inbound/api-use-cases";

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
