import type {
  PlanningOperations,
  LaboratoryOperations,
  InventoryOperations,
  SanitationOperations,
} from "./municipal-operations";
import type { IdempotentResult } from "../../../core/application/ports/idempotency";
import type { OperationalRecord } from "../../../core/domain/operational-record";
import type { IdentityOperationsPort } from "../../../core/application/ports/identity-operations";
import type { LoginAttemptOperationsPort } from "../../../core/application/ports/login-attempts";
import type { GetOperationalReportSnapshotPort } from "./operational-reports";
import type { ResolveReportPeriodPort } from "./report-period";
import type { MunicipalAccessPort } from "../../../core/application/ports/municipal-access";
import type { ModuleEntitlementGuard } from "../../../core/application/module-entitlement-guard";
import type { ReportProperty } from "../domain/operational-report-snapshot";
import type { ResidentPrivacyOperations } from "../../../core/application/resident-privacy-operations";
import type { ReadCachePort } from "../../../core/application/ports/read-cache";
import type { DomainEventBus } from "../../../core/application/domain-event-bus";
import type { OrganizationDirectoryPort } from "../../../core/application/ports/organization-directory-port";
import type { PlanningCycleRepository } from "./planning-cycle-repository";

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
export interface ManagementStockRecord {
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

/** Contratos agregados da borda HTTP, sem dependência de módulos concretos. */
export interface ApiAceOperations {
  createVisit(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
    operationUuid: string,
  ): Promise<IdempotentResult<OperationalRecord>>;
  visit(id: string, municipalityId: string): Promise<OperationalRecord | null>;
  visits(filters: {
    municipalityId: string;
    aceId?: string;
    propertyId?: string;
  }): Promise<readonly OperationalRecord[]>;
  latestVisit(
    propertyId: string,
    municipalityId: string,
  ): Promise<OperationalRecord | null>;
  createOccurrence(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): Promise<OperationalRecord | null>;
  occurrences(
    visitId: string | undefined,
    municipalityId: string,
  ): Promise<readonly OperationalRecord[]>;
  createAttachment(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): Promise<OperationalRecord | null>;
  attachments(
    visitId: string,
    municipalityId: string,
  ): Promise<readonly OperationalRecord[]>;
  createReturn(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
  ): Promise<OperationalRecord>;
  returns(filters: {
    municipalityId: string;
    aceId?: string;
    propertyId?: string;
    cicloId?: string;
  }): Promise<readonly OperationalRecord[]>;
  upsertAssignment(
    payload: Record<string, unknown>,
    municipalityId: string,
  ): Promise<OperationalRecord>;
  assignments(
    aceId: string | undefined,
    municipalityId: string,
  ): Promise<readonly OperationalRecord[]>;
}

export interface ApiSyncOperations {
  synchronize(
    operationUuid: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): Promise<IdempotentResult<OperationalRecord>>;
  findByOperationUuid(
    operationUuid: string,
    municipalityId: string,
  ): Promise<OperationalRecord | null>;
  list(municipalityId: string): Promise<readonly OperationalRecord[]>;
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
  organizationDirectory: OrganizationDirectoryPort;
  territoryReader: {
    listTerritories(
      municipalityId: string,
    ): Promise<readonly ManagementTerritoryRecord[]>;
    mapBounds(municipalityId: string): Promise<ManagementMapBounds | null>;
    listLocationEvents(
      municipalityId: string,
      filters?: { agentIds?: readonly string[] },
    ): Promise<readonly ManagementLocationEvent[]>;
  };
  planningCycleReader: PlanningCycleRepository;
  stockProductReader: {
    listProducts(
      municipalityId: string,
    ): Promise<readonly ManagementStockRecord[]>;
    getProduct(
      municipalityId: string,
      productId: string,
    ): Promise<ManagementStockRecord | null>;
  };
  sampleReader: {
    list(municipalityId: string): Promise<readonly ManagementSampleRecord[]>;
  };
  aceOperations: ApiAceOperations;
  syncOperations: ApiSyncOperations;
  planningOperations: PlanningOperations;
  laboratoryOperations: LaboratoryOperations;
  inventoryOperations: InventoryOperations;
  sanitationOperations: SanitationOperations;
  residentPrivacyOperations?: ResidentPrivacyOperations;
}
