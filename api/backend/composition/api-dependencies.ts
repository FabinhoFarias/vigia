import type { ApiUseCases } from "../application/ports/inbound/api-use-cases";
import { MockOperationalReportRepository } from "../adapters/outbound/mock/mock-operational-report-repository";
import { MockPropertyRepository } from "../adapters/outbound/mock/mock-property-repository";
import { memoryLoginAttemptStore } from "../adapters/outbound/mock/in-memory-login-attempt-store";
import { mockIdentityProvider } from "../adapters/outbound/mock/mock-identity-provider";
import { mockAceOperationsRepository } from "../adapters/outbound/mock/mock-ace-operations-repository";
import { mockWorkflowRepository } from "../adapters/outbound/mock/mock-workflow-repository";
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

/** @deprecated Importe o contrato de entrada em application/ports/inbound. */
export type { ApiUseCases as ApiDependencies } from "../application/ports/inbound/api-use-cases";

/** Plugin de infraestrutura de consulta e cadastro de imóveis. */
export const mockPropertyPlugin: ApiPlugin = {
  name: "mock-properties",
  createDependencies() {
    const repository = new MockPropertyRepository();
    return {
      properties: {
        get: new GetPropertyUseCase(repository),
        list: new ListPropertiesUseCase(repository),
      },
    };
  },
};

/** Plugin de identidade demo e controle de tentativas de autenticação. */
export const mockIdentityPlugin: ApiPlugin = {
  name: "mock-identity",
  createDependencies() {
    return {
      identity: new IdentityUseCases(mockIdentityProvider),
      loginAttempts: new ManageLoginAttemptsUseCase(memoryLoginAttemptStore),
    };
  },
};

/** Plugin que compõe consultas de relatórios a partir dos repositórios. */
export const mockReportPlugin: ApiPlugin = {
  name: "mock-operational-reports",
  createDependencies() {
    return {
      operationalReports: new GetOperationalReportSnapshotUseCase(
        new MockOperationalReportRepository(
          new MockPropertyRepository(),
          mockAceOperationsRepository,
        ),
      ),
      resolveReportPeriod: new ResolveReportPeriodUseCase(),
    };
  },
};

/** Plugin de catálogos territoriais, usuários, ciclos e insumos. */
export const mockMunicipalCatalogPlugin: ApiPlugin = {
  name: "mock-municipal-catalog",
  createDependencies() {
    const catalog = new MunicipalCatalogUseCases(
      new MockMunicipalCatalogRepository(),
    );
    return {
      municipalCatalog: catalog,
      municipalAccess: new MunicipalAccessPolicy(
        catalog.secretaryForUnit.bind(catalog),
      ),
    };
  },
};

/** Plugin de persistência das operações do ACE. */
export const mockAcePlugin: ApiPlugin = {
  name: "mock-ace-operations",
  createDependencies() {
    return {
      aceOperations: new AceOperationUseCases(mockAceOperationsRepository),
    };
  },
};

/** Plugin de persistência de planejamento, estoque e saneamento. */
export const mockWorkflowPlugin: ApiPlugin = {
  name: "mock-workflows",
  createDependencies() {
    return {
      workflowOperations: new WorkflowUseCases(mockWorkflowRepository),
    };
  },
};

/** Plugin compatível que agrupa os plugins mock de todos os domínios. */
export const mockApiPlugin: ApiPlugin = {
  name: "mock-in-memory",
  createDependencies() {
    return Object.assign(
      {},
      mockPropertyPlugin.createDependencies(),
      mockIdentityPlugin.createDependencies(),
      mockReportPlugin.createDependencies(),
      mockMunicipalCatalogPlugin.createDependencies(),
      mockAcePlugin.createDependencies(),
      mockWorkflowPlugin.createDependencies(),
    );
  },
};

/** Composição padrão local; produção pode selecionar outros plugins. */
export function createMockApiDependencies(): ApiUseCases {
  return composeApiDependencies([
    mockPropertyPlugin,
    mockIdentityPlugin,
    mockReportPlugin,
    mockMunicipalCatalogPlugin,
    mockAcePlugin,
    mockWorkflowPlugin,
  ]);
}
