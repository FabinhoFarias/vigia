import type {
  MunicipalCatalogOperations,
  AceOperations,
  WorkflowOperations,
  PlanningOperations,
  LaboratoryOperations,
  InventoryOperations,
  SanitationOperations,
} from "./municipal-operations";
import type { IdentityOperationsPort } from "../../../core/application/ports/identity-operations";
import type { LoginAttemptOperationsPort } from "../../../core/application/ports/login-attempts";
import type { GetOperationalReportSnapshotPort } from "./operational-reports";
import type { ResolveReportPeriodPort } from "./report-period";
import type { MunicipalAccessPort } from "../../../core/application/ports/municipal-access";
import type { ModuleEntitlementGuard } from "../../../core/application/module-entitlement-guard";
import type { CycleRecord } from "../domain/cycle";
import type { MunicipalityOrganizationRecord } from "../../../core/domain/organization/organization";
import type { MunicipalUserRecord } from "../../../core/domain/identity/municipal-user";
import type { ReportProperty } from "../domain/operational-report-snapshot";
import type { ResidentPrivacyOperations } from "../../../core/application/resident-privacy-operations";
import type { ReadCachePort } from "../../../core/application/ports/read-cache";
import type { DomainEventBus } from "../../../core/application/domain-event-bus";

/** Read contracts owned by gestão; adapters supply projections from other domains. */
export interface ManagementTerritoryRecord extends Record<string, unknown> {
  id: string;
  municipalityId: string;
  nome: string;
  zona?: string;
}
export interface ManagementSampleRecord extends Record<string, unknown> {
  id: string;
  municipalityId: string;
  imovelId: string;
  status: string;
  resultado: unknown;
}
export interface ManagementStockRecord extends Record<string, unknown> {
  id: string;
  municipalityId: string;
  nome: string;
  saldo: number;
  unidade: string;
}
export interface ManagementLocationEvent {
  municipalityId: string;
  agentId: string;
  latitude: number;
  longitude: number;
  timestamp: string;
  kind: "posicao" | "foco";
  cycleId?: string;
}
export interface ManagementMapBounds {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}
export interface GetManagementPropertyPort {
  execute(id: string, municipalityId: string): Promise<ReportProperty | null>;
}
export interface ListManagementPropertiesPort {
  execute(query: {
    search?: string;
    block?: number;
    assignedAceId?: string;
    municipalityId: string;
  }): Promise<ReportProperty[]>;
}
export interface ManagementPropertyReader {
  get: GetManagementPropertyPort;
  list: {
    execute(query: {
      municipalityId: string;
      assignedAceId?: string;
    }): Promise<Array<ReportProperty & Record<string, unknown>>>;
  };
}

/** Casos de uso disponibilizados à borda HTTP da aplicação. */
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
  municipalCatalog: MunicipalCatalogOperations<
    MunicipalUserRecord,
    ManagementTerritoryRecord,
    CycleRecord,
    ManagementSampleRecord,
    ManagementStockRecord,
    MunicipalityOrganizationRecord,
    ManagementLocationEvent,
    ManagementMapBounds
  >;
  aceOperations: AceOperations;
  workflowOperations: WorkflowOperations;
  /** Capacidades granulares para substituição incremental por módulo. */
  planningOperations?: PlanningOperations;
  laboratoryOperations?: LaboratoryOperations;
  inventoryOperations?: InventoryOperations;
  sanitationOperations?: SanitationOperations;
  residentPrivacyOperations?: ResidentPrivacyOperations;
}
