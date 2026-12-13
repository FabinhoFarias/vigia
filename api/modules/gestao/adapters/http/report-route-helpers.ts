import type { Request, Response } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";
import {
  ReportQueryService,
  type ReportActor,
} from "../../application/report-query-service";

const actorFor = (request: Request): ReportActor => request.user!;
const queryValue = (request: Request, name: string) =>
  request.query[name] ? String(request.query[name]) : undefined;

/** Adapter HTTP fino: mapeia query/principal para o caso de consulta e serializa o resultado. */
export function createReportRouteHelpers(
  services: Pick<
    ApiRouteServices,
    | "catalogData"
    | "resourceInScope"
    | "userInScope"
    | "operationalReports"
    | "resolveReportPeriod"
    | "crypto"
    | "aceOperations"
    | "propertyQueries"
  >,
) {
  const application = new ReportQueryService({
    cycles: () => services.catalogData.ciclos,
    users: () => services.catalogData.usuarios,
    territories: () => services.catalogData.territorios,
    visits: services.aceOperations,
    properties: services.propertyQueries,
    operationalReports: services.operationalReports,
    resolveReportPeriod: services.resolveReportPeriod,
    isResourceInScope: (actor, resource) =>
      services.resourceInScope(
        { user: actor } as Request,
        resource as Parameters<typeof services.resourceInScope>[1],
      ),
    isUserInScope: (actor, user) =>
      services.userInScope(
        { user: actor } as Request,
        user as Parameters<typeof services.userInScope>[1],
      ),
    generateId: () => services.crypto.randomUUID(),
  } as ConstructorParameters<typeof ReportQueryService>[0]);

  const weeklyReportHandler = async (request: Request, response: Response) => {
    const result = await application.weekly({
      actor: actorFor(request),
      cycleId: queryValue(request, "cicloId"),
      aceId: queryValue(request, "aceId"),
      week: queryValue(request, "semana"),
      startDate: queryValue(request, "dataInicio"),
      endDate: queryValue(request, "dataFim"),
    });
    return response.status(result.status).json(result.body);
  };
  const cycleReportHandler = async (request: Request, response: Response) => {
    const result = await application.cycle({
      actor: actorFor(request),
      cycleId: queryValue(request, "cicloId"),
      aceId: queryValue(request, "aceId"),
    });
    return response.status(result.status).json(result.body);
  };
  const dailyReport = (request: Request) =>
    application.daily({
      actor: actorFor(request),
      cycleId: queryValue(request, "cicloId"),
      date: queryValue(request, "data"),
      aceId: queryValue(request, "aceId"),
    });
  const aceHistory = (request: Request) =>
    application.aceHistory({
      actor: actorFor(request),
      aceId: String(request.params.id ?? ""),
      cycleId: queryValue(request, "cicloId"),
    });
  const personalHistory = (request: Request) =>
    application.personalHistory({
      actor: actorFor(request),
      cycleId: queryValue(request, "cicloId"),
      date: queryValue(request, "data"),
      week: queryValue(request, "semana"),
    });
  const resolvePeriod = (request: Request) =>
    application.resolvePeriod({
      period: queryValue(request, "periodo") ?? "",
      reference: queryValue(request, "referencia") ?? "",
      municipalityId: actorFor(request).municipalityId,
      aceId: queryValue(request, "aceId"),
    });

  return {
    isValidDateOnly: application.isValidDateOnly.bind(application),
    operationalReportSnapshot: (
      municipalityId: string,
      cycleId: string | undefined,
      request: Request,
    ) =>
      application.operationalReportSnapshot(
        municipalityId,
        cycleId,
        actorFor(request),
      ),
    municipalityName: application.municipalityName.bind(application),
    defaultCycleId: application.defaultCycleId.bind(application),
    cycleKeyForId: (cycleId: string) => {
      const cycle = services.catalogData.ciclos.find(
        (item) => item.id === cycleId,
      );
      if (!cycle) return undefined;
      const start = new Date(`${cycle.inicio}T12:00:00`);
      return `${start.getFullYear()}-${Math.floor(start.getMonth() / 2) + 1}`;
    },
    cycleBelongsToMunicipality:
      application.cycleBelongsToMunicipality.bind(application),
    weeklyReportHandler,
    cycleReportHandler,
    dailyReport,
    aceHistory,
    personalHistory,
    resolvePeriod,
  };
}
