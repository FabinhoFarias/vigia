import type { Request, Response } from "express";
import type * as crypto from "node:crypto";
import type { z } from "zod";
import type { ApiUseCases } from "./modules/gestao/application/api-use-cases";
import type { Property } from "./modules/territorios/domain/property";
import type { OperationalRecord } from "./core/domain/operational-record";
import type { requirePermission } from "./core/adapters/http/security";
import type { validateBody } from "./core/adapters/http/request-context";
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
  planningOperations: NonNullable<ApiUseCases["planningOperations"]>;
  laboratoryOperations: NonNullable<ApiUseCases["laboratoryOperations"]>;
  inventoryOperations: NonNullable<ApiUseCases["inventoryOperations"]>;
  sanitationOperations: NonNullable<ApiUseCases["sanitationOperations"]>;
  propertyQueries: ApiUseCases["properties"];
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
    properties: Property[];
    assignedProperties: Property[];
    visits: OperationalRecord[];
    visitedPropertyIds: Set<string>;
    cicloId: string;
  }>;
  operationalReportSnapshot(
    municipalityId: string,
    cycleId: string | undefined,
    request: Request,
  ): Promise<{
    properties: Property[];
    assignedProperties: Property[];
    visits: OperationalRecord[];
    returns: OperationalRecord[];
  }>;
  scopedPropertyIds(request: Request): Promise<Set<string>>;
  getScopedProperties(request: Request): Promise<Property[]>;
  scopedTerritories(
    request: Request,
  ): Promise<ReturnType<ApiUseCases["municipalCatalog"]["territories"]>>;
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
  ): Promise<Property | null>;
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
