import type { Request, Response } from "express";
import type * as crypto from "node:crypto";
import type { z } from "zod";
import type { ApiUseCases } from "./hosts/api-use-cases";
import type { ManagementTerritoryRecord } from "./modules/gestao/application/management-read-ports";
import type { PropertyProjection } from "./core/domain/property-projection";
import type { ReportProperty } from "./modules/gestao/domain/operational-report-snapshot";
import type {
  FieldVisitRecord,
  NormalizedFieldVisitRecord,
  SyncOperationRecord,
} from "./modules/campo/application/contracts";
import type { TaskOperations } from "./modules/gestao/application/task-operations";
import type {
  ReportVisitRecord,
  ReportReturnRecord,
} from "./modules/gestao/application/report-records";
import type {
  TerritoryAssignmentRecord,
  TerritoryBlockRecord,
  TerritoryCoverageRecord,
  TerritoryPrioritizationRecord,
  TerritoryVisitRecord,
} from "./modules/territorios/application/territory-read-models";
import type { requirePermission } from "./core/adapters/http/security";
import type { validateBody } from "./core/adapters/http/request-context";
import type { ReportPeriodResolution } from "./modules/gestao/application/report-period";
import type * as requestSchemas from "./core/adapters/http/request-schemas";

/** Tipos compartilhados entre adapters HTTP e composition root. */
export type RouteUtilities = {
  crypto: typeof crypto;
  z: typeof z;
  requirePermission: typeof requirePermission;
  validateBody: typeof validateBody;
} & typeof requestSchemas;

/** Contexto tipado injetado pelo composition root nos adapters HTTP. */
export interface ApiRouteServices extends ApiUseCases, RouteUtilities {
  normalizeCycleId(rawCycleId?: string | null): string | undefined;
  resolveCycleId(
    rawCycleId: string | null | undefined,
    municipalityId: string,
  ): Promise<string | undefined>;
  normalizePropertyReference(rawId: string): string;
  planningOperations: NonNullable<ApiUseCases["planningOperations"]>;
  laboratoryOperations: NonNullable<ApiUseCases["laboratoryOperations"]>;
  inventoryOperations: NonNullable<ApiUseCases["inventoryOperations"]>;
  sanitationOperations: NonNullable<ApiUseCases["sanitationOperations"]>;
  taskOperations: TaskOperations;
  propertyQueries: ApiUseCases["properties"];
  dailyReport(request: Request): Promise<{ status: number; body: unknown }>;
  resolvePeriod(request: Request): Promise<ReportPeriodResolution>;
  aceHistory(request: Request): Promise<{ status: number; body: unknown }>;
  personalHistory(request: Request): Promise<{ status: number; body: unknown }>;
  weeklyReportHandler(request: Request, response: Response): Promise<unknown>;
  cycleReportHandler(request: Request, response: Response): Promise<unknown>;
  isValidDateOnly(value: string): boolean;
  resourceInScope(
    request: Request,
    resource: {
      municipalityId?: string;
      secretariaId?: string;
      unidadeId?: string;
    },
  ): boolean;
  userInScope(
    request: Request,
    target: {
      id: string;
      municipalityId: string;
      secretariaId?: string;
      unidadeIds?: string[];
    },
  ): boolean;
  territoryInScope(
    request: Request,
    territory: ManagementTerritoryRecord,
  ): boolean;
  synchronizationInScope(
    request: Request,
    record: SyncOperationRecord | null,
  ): boolean;
  operationalSnapshot(
    municipalityId: string,
    cycleId?: string,
    request?: Request,
  ): Promise<{
    properties: ReportProperty[];
    assignedProperties: ReportProperty[];
    visits: FieldVisitRecord[];
    visitedPropertyIds: Set<string>;
    cicloId: string;
  }>;
  visitsInCycle(
    visits: readonly FieldVisitRecord[],
    municipalityId: string,
    cycleId?: string,
  ): Promise<FieldVisitRecord[]>;
  operationalReportSnapshot(
    municipalityId: string,
    cycleId: string | undefined,
    request: Request,
  ): Promise<{
    properties: PropertyProjection[];
    assignedProperties: PropertyProjection[];
    visits: ReportVisitRecord[];
    returns: ReportReturnRecord[];
  }>;
  scopedPropertyIds(request: Request): Promise<Set<string>>;
  getScopedProperties(request: Request): Promise<PropertyProjection[]>;
  scopedTerritories(
    request: Request,
  ): Promise<readonly ManagementTerritoryRecord[]>;
  territoryCoverage(input: {
    municipalityId: string;
    cycleId: string;
    properties: readonly PropertyProjection[];
    assignedProperties: readonly PropertyProjection[];
    visitedPropertyIds: ReadonlySet<string>;
  }): TerritoryCoverageRecord;
  territoryPrioritization(input: {
    municipalityId: string;
    territories: readonly ManagementTerritoryRecord[];
    properties: readonly ReportProperty[];
    visits: readonly TerritoryVisitRecord[];
  }): TerritoryPrioritizationRecord[];
  territoryBlocks(
    request: Request,
    input: {
      municipalityId: string;
      role?: string;
      userId?: string;
      properties: readonly ReportProperty[];
      territories: readonly ManagementTerritoryRecord[];
      assignments: readonly TerritoryAssignmentRecord[];
      visits: readonly TerritoryVisitRecord[];
    },
  ): TerritoryBlockRecord[];
  projectTerritoryProperty(
    property: PropertyProjection,
    input?: {
      zone?: string;
      visitsByCycle?: Record<
        string,
        {
          id: string;
          acesso: string;
          situacao?: string;
          dataAtividade: string;
          visitadoEm?: string;
          formulario: { depositos: Record<string, number> };
        } | null
      >;
      latestVisit?: FieldVisitRecord | null;
      demoCoordinates?: boolean;
      semVisita?: boolean;
    },
  ): Record<string, unknown>;
  normalizeVisit(
    visit: FieldVisitRecord | null,
  ): NormalizedFieldVisitRecord | null;
  municipalityName(municipalityId: string): string;
  defaultCycleId(municipalityId: string): Promise<string>;
  cycleKeyForId(
    cycleId: string,
    municipalityId: string,
  ): Promise<string | undefined>;
  visitIndexByPropertyAndCycle(municipalityId: string): Promise<
    Map<
      string,
      Record<
        string,
        {
          id: string;
          acesso: "REALIZADO" | "FECHADO" | "RECUSA";
          dataAtividade: string;
          formulario: { depositos: Record<string, number> };
        } | null
      >
    >
  >;
  latestVisitIndexByProperty(
    municipalityId: string,
  ): Promise<Map<string, FieldVisitRecord>>;
  cycleBelongsToMunicipality(
    cycleId: string,
    municipalityId: string,
  ): Promise<boolean>;
  propertyBelongsToRequest(
    propertyId: unknown,
    request: Request,
  ): Promise<PropertyProjection | null>;
  visitBelongsToRequest(
    visitId: string,
    request: Request,
  ): Promise<FieldVisitRecord | null>;
  demoUserLogin(
    request: Request,
    response: Response,
    clientType: "WEB" | "MOBILE",
  ): Promise<unknown>;
  weeklyReportHandler(request: Request, response: Response): Promise<unknown>;
  cycleReportHandler(request: Request, response: Response): Promise<unknown>;
}
