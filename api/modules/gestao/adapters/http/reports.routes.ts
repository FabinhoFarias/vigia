import type { Express, Request } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";
import { cachedJson } from "../../../../core/adapters/http/scoped-read-response";

export function registerRoutes(app: Express, context: ApiRouteServices) {
  const {
    dailyReport,
    resolvePeriod,
    aceHistory,
    personalHistory,
    weeklyReportHandler,
    cycleReportHandler,
    resolveCycleId,
    requirePermission,
  } = context;

  app.get(
    "/v1/:municipalityId/relatorios/diario",
    requirePermission("reports:read"),
    async (request, response) => {
      const cycleId = await resolveCycleId(
        request.query.cicloId ? String(request.query.cicloId) : undefined,
        request.user!.municipalityId,
      );
      const result = await dailyReport(request);
      if (result.status !== 200 || !("data" in (result.body as object)))
        return response.status(result.status).json(result.body);
      return cachedJson({
        context,
        request,
        response,
        resource: "relatorio-diario",
        cycleId,
        load: () => (result.body as { data: unknown }).data,
      });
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
    async (request, response) => {
      const resolution = await resolvePeriod(request);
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
      if (result.status !== 200 || !("data" in (result.body as object)))
        return response.status(result.status).json(result.body);
      return cachedJson({
        context,
        request,
        response,
        resource: `historico-ace:${String(request.params.id)}`,
        cycleId: await resolveCycleId(
          request.query.cicloId ? String(request.query.cicloId) : undefined,
          request.user!.municipalityId,
        ),
        load: () => (result.body as { data: unknown }).data,
      });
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
