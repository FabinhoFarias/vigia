import type { Request, Response } from "express";
import type * as crypto from "node:crypto";
import type { z } from "zod";
import type { ApiUseCases } from "./modules/gestao/application/api-use-cases";
import type { PropertyProjection } from "./core/domain/property-projection";
import type { OperationalRecord } from "./core/domain/operational-record";
import type { ReportProperty } from "./modules/gestao/domain/operational-report-snapshot";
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
  ): string | undefined;
  normalizePropertyReference(rawId: string): string;
  planningOperations: NonNullable<ApiUseCases["planningOperations"]>;
  laboratoryOperations: NonNullable<ApiUseCases["laboratoryOperations"]>;
  inventoryOperations: NonNullable<ApiUseCases["inventoryOperations"]>;
  sanitationOperations: NonNullable<ApiUseCases["sanitationOperations"]>;
  propertyQueries: ApiUseCases["properties"];
  dailyReport(request: Request): Promise<{ status: number; body: unknown }>;
  resolvePeriod(request: Request): ReportPeriodResolution;
  aceHistory(request: Request): Promise<{ status: number; body: unknown }>;
  personalHistory(request: Request): Promise<{ status: number; body: unknown }>;
  weeklyReportHandler(request: Request, response: Response): Promise<unknown>;
  cycleReportHandler(request: Request, response: Response): Promise<unknown>;
  catalogData: {
    readonly usuarios: ReturnType<ApiUseCases["municipalCatalog"]["users"]>;
    readonly territorios: ReturnType<
      ApiUseCases["municipalCatalog"]["territories"]
    >;
    readonly ciclos: ReturnType<ApiUseCases["municipalCatalog"]["cycles"]>;
    readonly amostras: ReturnType<ApiUseCases["municipalCatalog"]["samples"]>;
    readonly estoque: ReturnType<ApiUseCases["municipalCatalog"]["stock"]>;
  };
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
    territory: ReturnType<
      ApiUseCases["municipalCatalog"]["territories"]
    >[number],
  ): boolean;
  synchronizationInScope(
    request: Request,
    record: Record<string, unknown> | null,
  ): boolean;
  operationalSnapshot(
    municipalityId: string,
    cycleId?: string,
    request?: Request,
  ): Promise<{
    properties: ReportProperty[];
    assignedProperties: ReportProperty[];
    visits: OperationalRecord[];
    visitedPropertyIds: Set<string>;
    cicloId: string;
  }>;
  visitsInCycle(
    visits: readonly OperationalRecord[],
    municipalityId: string,
    cycleId?: string,
  ): OperationalRecord[];
  operationalReportSnapshot(
    municipalityId: string,
    cycleId: string | undefined,
    request: Request,
  ): Promise<{
    properties: PropertyProjection[];
    assignedProperties: PropertyProjection[];
    visits: OperationalRecord[];
    returns: OperationalRecord[];
  }>;
  scopedPropertyIds(request: Request): Promise<Set<string>>;
  getScopedProperties(request: Request): Promise<PropertyProjection[]>;
  scopedTerritories(
    request: Request,
  ): Promise<ReturnType<ApiUseCases["municipalCatalog"]["territories"]>>;
  territoryCoverage(input: {
    municipalityId: string;
    cycleId: string;
    properties: readonly PropertyProjection[];
    assignedProperties: readonly PropertyProjection[];
    visitedPropertyIds: ReadonlySet<string>;
  }): Record<string, number | string>;
  territoryPrioritization(input: {
    municipalityId: string;
    territories: readonly ReturnType<
      ApiUseCases["municipalCatalog"]["territories"]
    >[number][];
    properties: readonly ReportProperty[];
    visits: readonly OperationalRecord[];
  }): Array<Record<string, unknown>>;
  territoryBlocks(
    request: Request,
    input: {
      municipalityId: string;
      role?: string;
      userId?: string;
      properties: readonly ReportProperty[];
      territories: readonly ReturnType<
        ApiUseCases["municipalCatalog"]["territories"]
      >[number][];
      assignments: readonly Record<string, unknown>[];
      visits: readonly OperationalRecord[];
    },
  ): Array<Record<string, unknown>>;
  projectTerritoryProperty(
    property: PropertyProjection,
    input?: {
      zone?: string;
      visitsByCycle?: Record<string, unknown>;
      latestVisit?: unknown;
      demoCoordinates?: boolean;
      semVisita?: boolean;
    },
  ): Record<string, unknown>;
  normalizeVisit(
    visit: Record<string, unknown> | null,
  ): Record<string, unknown> | null;
  municipalityName(municipalityId: string): string;
  defaultCycleId(municipalityId: string): string;
  cycleKeyForId(cycleId: string): string | undefined;
  visitIndexByPropertyAndCycle(municipalityId: string): Map<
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
  >;
  latestVisitIndexByProperty(
    municipalityId: string,
  ): Map<string, Record<string, unknown>>;
  cycleBelongsToMunicipality(cycleId: string, municipalityId: string): boolean;
  propertyBelongsToRequest(
    propertyId: unknown,
    request: Request,
  ): Promise<PropertyProjection | null>;
  visitBelongsToRequest(
    visitId: string,
    request: Request,
  ): Promise<OperationalRecord | null>;
  demoUserLogin(
    request: Request,
    response: Response,
    clientType: "WEB" | "MOBILE",
  ): Promise<unknown>;
  weeklyReportHandler(request: Request, response: Response): Promise<unknown>;
  cycleReportHandler(request: Request, response: Response): Promise<unknown>;
}
