import type { Express, Request } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";

export function registerRoutes(app: Express, context: ApiRouteServices) {
  const {
    dailyReport,
    resolvePeriod,
    aceHistory,
    personalHistory,
    weeklyReportHandler,
    cycleReportHandler,
    requirePermission,
  } = context;

  app.get(
    "/v1/:municipalityId/relatorios/diario",
    requirePermission("reports:read"),
    async (request, response) => {
      const result = await dailyReport(request);
      return response.status(result.status).json(result.body);
    },
  );

  app.get(
    "/v1/:municipalityId/relatorios/semanal",
    requirePermission("reports:read"),
    weeklyReportHandler,
  );

  app.get(
    "/v1/:municipalityId/relatorios/ciclo",
    requirePermission("reports:read"),
    cycleReportHandler,
  );

  app.get(
    "/v1/:municipalityId/relatorios/periodo",
    requirePermission("reports:read"),
    (request, response) => {
      const resolution = resolvePeriod(request);
      if ("error" in resolution)
        return response
          .status(resolution.status)
          .json({ error: resolution.error });
      const delegatedRequest = Object.create(request) as Request;
      Object.defineProperty(delegatedRequest, "query", {
        value: resolution.query,
      });
      return resolution.report === "CICLO"
        ? cycleReportHandler(delegatedRequest, response)
        : weeklyReportHandler(delegatedRequest, response);
    },
  );

  app.get(
    "/v1/:municipalityId/usuarios/aces/:id/historico",
    requirePermission("reports:read"),
    async (request, response) => {
      const result = await aceHistory(request);
      return response.status(result.status).json(result.body);
    },
  );

  app.get(
    "/v1/:municipalityId/me/historico",
    requirePermission("visits:read"),
    async (request, response) => {
      const result = await personalHistory(request);
      return response.status(result.status).json(result.body);
    },
  );
}
