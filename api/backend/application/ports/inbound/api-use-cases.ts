import type {
  MunicipalCatalogOperations,
  AceOperations,
  WorkflowOperations,
  PlanningOperations,
  LaboratoryOperations,
  InventoryOperations,
  SanitationOperations,
} from "./municipal-operations";
import type { IdentityOperationsPort } from "./identity-operations";
import type { LoginAttemptOperationsPort } from "./login-attempts";
import type { GetOperationalReportSnapshotPort } from "./operational-reports";
import type { GetPropertyPort, ListPropertiesPort } from "./property-queries";
import type { ResolveReportPeriodPort } from "./report-period";
import type { MunicipalAccessPort } from "./municipal-access";
import type { ModuleEntitlementGuard } from "../../../../core/application/module-entitlement-guard";
import type { CycleRecord } from "../../../domain/planning/cycle";
import type { MapBoundsRecord } from "../../../domain/geography/map-bounds";
import type { MunicipalityOrganizationRecord } from "../../../domain/organization/organization";
import type { MunicipalUserRecord } from "../../../domain/identity/municipal-user";
import type { SampleRecord } from "../../../domain/laboratory/sample-record";
import type { StockProductRecord } from "../../../domain/inventory/stock-product";
import type { TerritoryRecord } from "../../../domain/geography/territory";
import type { MunicipalAgentLocationEvent } from "../../../domain/geography/location-event";

/** Casos de uso disponibilizados à borda HTTP da aplicação. */
export interface ApiUseCases {
  moduleEntitlementGuard?: ModuleEntitlementGuard;
  properties: { get: GetPropertyPort; list: ListPropertiesPort };
  identity: IdentityOperationsPort;
  loginAttempts: LoginAttemptOperationsPort;
  operationalReports: GetOperationalReportSnapshotPort;
  resolveReportPeriod: ResolveReportPeriodPort;
  municipalAccess: MunicipalAccessPort;
  municipalCatalog: MunicipalCatalogOperations<
    MunicipalUserRecord,
    TerritoryRecord,
    CycleRecord,
    SampleRecord,
    StockProductRecord,
    MunicipalityOrganizationRecord,
    MunicipalAgentLocationEvent,
    MapBoundsRecord
  >;
  aceOperations: AceOperations;
  workflowOperations: WorkflowOperations;
  /** Capacidades granulares para substituição incremental por módulo. */
  planningOperations?: PlanningOperations;
  laboratoryOperations?: LaboratoryOperations;
  inventoryOperations?: InventoryOperations;
  sanitationOperations?: SanitationOperations;
}
