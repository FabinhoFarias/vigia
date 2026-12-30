import type { ReadCachePort } from "../core/application/ports/read-cache";
import type { DomainEventBus } from "../core/application/domain-event-bus";
import type { IdentityOperationsPort } from "../core/application/ports/identity-operations";
import type { LoginAttemptOperationsPort } from "../core/application/ports/login-attempts";
import type { MunicipalAccessPort } from "../core/application/ports/municipal-access";
import type { OrganizationDirectoryPort } from "../core/application/ports/organization-directory-port";
import type { ModuleEntitlementGuard } from "../core/application/module-entitlement-guard";
import type { ResidentPrivacyOperations } from "../core/application/resident-privacy-operations";
import type { AceOperations } from "../modules/campo/application/ace-operations";
import type { AttachmentStoragePort } from "../modules/campo/application/attachment-storage-port";
import type { SyncOperationRepository } from "../modules/campo/application/sync-operation-repository";
import type { InventoryOperations } from "../modules/estoque/application/stock-contracts";
import type { StockRepository } from "../modules/estoque/application/stock-repository";
import type { LaboratoryOperations } from "../modules/laboratorio/application/laboratory-contracts";
import type { LaboratorySampleRepository } from "../modules/laboratorio/application/sample-repository";
import type {
  PlanningOperations,
  SanitationOperations,
} from "../modules/gestao/application/municipal-operations";
import type { GetOperationalReportSnapshotPort } from "../modules/gestao/application/operational-reports";
import type { ResolveReportPeriodPort } from "../modules/gestao/application/report-period";
import type {
  GetManagementPropertyPort,
  ListManagementPropertiesPort,
} from "../modules/gestao/application/management-read-ports";
import type { PlanningCycleRepository } from "../modules/gestao/application/planning-cycle-repository";
import type { TerritoryReader } from "../modules/territorios/application/territory-reader";
import type { TaskOperations } from "../modules/gestao/application/task-operations";
import type { MunicipalAdminConfigurationReader } from "../core/application/ports/municipal-admin-configuration-reader";
import type { MunicipalAdminConfigurationOperations } from "../core/application/municipal-admin-configuration-operations";

export interface ApiUseCases {
  readCache?: ReadCachePort;
  domainEventBus?: DomainEventBus;
  moduleEntitlementGuard?: ModuleEntitlementGuard;
  properties: {
    get: GetManagementPropertyPort;
    list: ListManagementPropertiesPort;
  };
  identity: IdentityOperationsPort;
  loginAttempts: LoginAttemptOperationsPort;
  operationalReports: GetOperationalReportSnapshotPort;
  resolveReportPeriod: ResolveReportPeriodPort;
  municipalAccess: MunicipalAccessPort;
  organizationDirectory: OrganizationDirectoryPort;
  territoryReader: TerritoryReader;
  planningCycleReader: PlanningCycleRepository;
  stockProductReader: Pick<StockRepository, "listProducts" | "getProduct">;
  sampleReader: Pick<LaboratorySampleRepository, "list">;
  aceOperations: AceOperations;
  attachmentStorage: AttachmentStoragePort;
  syncOperations: SyncOperationRepository;
  planningOperations: PlanningOperations;
  laboratoryOperations: LaboratoryOperations;
  inventoryOperations: InventoryOperations;
  sanitationOperations: SanitationOperations;
  taskOperations: TaskOperations;
  residentPrivacyOperations?: ResidentPrivacyOperations;
  municipalAdminConfigurationReader?: MunicipalAdminConfigurationReader;
  municipalAdminConfigurationOperations?: MunicipalAdminConfigurationOperations;
  identityPersistenceMode?: "mock" | "prisma";
}

export type { ManagementTerritoryRecord } from "../modules/gestao/application/management-read-ports";
