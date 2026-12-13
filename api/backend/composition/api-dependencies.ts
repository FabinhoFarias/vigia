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
import type { AceMemoryStoreSeed } from "../../database/mock/stores/ace-memory-store";
import type { WorkflowMemoryStoreSeed } from "../../database/mock/stores/workflow-memory-store";

export type { ApiUseCases as ApiDependencies } from "../application/ports/inbound/api-use-cases";

export interface InMemoryDependenciesSeed {
  database?: InMemoryMockDatabaseSeed;
  ace?: AceMemoryStoreSeed;
  workflow?: WorkflowMemoryStoreSeed;
}

/** Único composition root: seleciona adapters e cria um grafo de dependências isolado. */
export function createInMemoryDependencies(
  seed: InMemoryDependenciesSeed = {},
): ApiUseCases {
  const database = createMockDatabase(seed.database);
  const propertyRepository = new MockPropertyRepository(database);
  const identityProvider = new MockIdentityProvider(database);
  const aceRepository = new InMemoryAceOperationsRepository(seed.ace, database);
  const workflowRepository = new MockWorkflowRepository(
    database,
    seed.workflow,
  );
  const catalog = new MunicipalCatalogUseCases(
    new MockMunicipalCatalogRepository(database),
  );

  return {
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
    workflowOperations: new WorkflowUseCases(workflowRepository),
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
