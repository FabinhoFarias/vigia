import type { Express, Request } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";
import {
  filterAceHistory,
  summarizeAceHistory,
  summarizePersonalVisitHistory,
} from "../../application/ace-history";
import { generateDailyOperationalReport } from "../../application/daily-report";

export function registerRoutes(app: Express, context: ApiRouteServices) {
  const {
    resolveReportPeriod,
    municipalCatalog,
    aceOperations,
    propertyQueries,
    catalogData,
    resourceInScope,
    userInScope,
    operationalReportSnapshot,
    municipalityName,
    defaultCycleId,
    cycleBelongsToMunicipality,
    isValidDateOnly,
    weeklyReportHandler,
    cycleReportHandler,
    crypto,
    requirePermission,
  } = context;

  app.get(
    "/v1/:municipalityId/relatorios/diario",
    requirePermission("reports:read"),
    async (request, response) => {
      const cicloId = request.query.cicloId
        ? String(request.query.cicloId)
        : undefined;
      if (
        cicloId &&
        !cycleBelongsToMunicipality(cicloId, request.user!.municipalityId)
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      const requestedDate = request.query.data
        ? String(request.query.data)
        : undefined;
      if (requestedDate && !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate))
        return response.status(400).json({
          error: {
            code: "INVALID_REPORT_DATE",
            message: "Informe a data no formato AAAA-MM-DD.",
          },
        });
      if (requestedDate && !isValidDateOnly(requestedDate))
        return response.status(400).json({
          error: {
            code: "INVALID_REPORT_DATE",
            message: "A data informada não existe no calendário.",
          },
        });
      const requestedAceId = request.query.aceId
        ? String(request.query.aceId)
        : undefined;
      if (
        requestedAceId &&
        !catalogData.usuarios.some(
          (user) =>
            user.id === requestedAceId &&
            user.funcao === "CAMPO" &&
            userInScope(request, user),
        )
      )
        return response.status(404).json({ error: "ACE não encontrado" });
      // ACEs consultam somente o próprio relatório; gestores podem informar
      // um ACE específico ou consultar o consolidado municipal.
      const aceId =
        request.user?.role === "AGENTE_CAMPO"
          ? request.user.id
          : requestedAceId;
      const reportCycleId =
        cicloId ?? defaultCycleId(request.user!.municipalityId);
      const cicloDoRelatorio = catalogData.ciclos.find(
        (cycle) =>
          cycle.id === reportCycleId &&
          cycle.municipalityId === request.user!.municipalityId,
      );
      if (
        requestedDate &&
        cicloDoRelatorio &&
        (requestedDate < cicloDoRelatorio.inicio ||
          requestedDate > cicloDoRelatorio.fim)
      ) {
        return response.status(400).json({
          error: {
            code: "REPORT_DATE_OUTSIDE_CYCLE",
            message:
              "A data selecionada está fora do período do ciclo informado.",
          },
        });
      }
      const snapshot = await operationalReportSnapshot(
        request.user!.municipalityId,
        reportCycleId,
        request,
      );
      const aceVisits = aceId
        ? snapshot.visits.filter((visit) => String(visit.aceId ?? "") === aceId)
        : snapshot.visits;
      const data = generateDailyOperationalReport({
        municipalityId: request.user!.municipalityId,
        municipalityName: municipalityName(request.user!.municipalityId),
        cycleId: reportCycleId,
        requestedDate,
        aceId,
        aceName: aceId
          ? (catalogData.usuarios.find((user) => user.id === aceId)?.nome ??
            aceId)
          : undefined,
        properties: snapshot.properties,
        visits: aceVisits,
        returns: snapshot.returns,
        territories: catalogData.territorios.filter(
          (territory) =>
            territory.municipalityId === request.user!.municipalityId &&
            resourceInScope(request, territory),
        ),
        generatedAt: new Date().toISOString(),
        generationId: crypto.randomUUID(),
      });
      return response.json({ data });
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
      const resolution = resolveReportPeriod.execute({
        period: String(request.query.periodo ?? ""),
        reference: String(request.query.referencia ?? ""),
        municipalityId: request.user!.municipalityId,
        aceId: request.query.aceId ? String(request.query.aceId) : undefined,
        cycles: municipalCatalog.cycles(),
      });
      if ("error" in resolution) {
        return response
          .status(resolution.status)
          .json({ error: resolution.error });
      }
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
      const aceId = String(request.params.id);
      const cicloId = request.query.cicloId
        ? String(request.query.cicloId)
        : undefined;
      const cicloDeCobertura =
        cicloId ?? defaultCycleId(request.user!.municipalityId);
      if (
        cicloId &&
        !cycleBelongsToMunicipality(cicloId, request.user!.municipalityId)
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      if (
        !catalogData.usuarios.some(
          (user) =>
            user.id === aceId &&
            user.funcao === "CAMPO" &&
            userInScope(request, user),
        )
      )
        return response.status(404).json({ error: "ACE não encontrado" });
      if (request.user?.role === "AGENTE_CAMPO" && aceId !== request.user.id)
        return response.status(404).json({ error: "ACE não encontrado" });
      const visits = aceOperations
        .visitsByAce(aceId, request.user!.municipalityId)
        .filter(
          (visit) =>
            !cicloId ||
            String(
              visit.cicloId ?? defaultCycleId(request.user!.municipalityId),
            ) === cicloId,
        );
      const properties = (
        await propertyQueries.list.execute({
          assignedAceId: aceId,
          municipalityId: request.user!.municipalityId,
        })
      ).filter(
        (property) =>
          property.municipalityId === request.user!.municipalityId &&
          resourceInScope(request, property),
      );
      const summary = summarizeAceHistory({
        municipalityId: request.user!.municipalityId,
        aceId,
        coverageCycleId: cicloDeCobertura,
        visits,
        assignedProperties: properties,
      });
      return response.json({
        data: {
          ...summary,
          cicloId: cicloDeCobertura,
          retornos: aceOperations.returns({
            aceId,
            cicloId,
            municipalityId: request.user!.municipalityId,
          }),
        },
      });
    },
  );

  app.get(
    "/v1/:municipalityId/me/historico",
    requirePermission("visits:read"),
    async (request, response) => {
      const aceId = request.user?.id ?? "";
      const cicloId = request.query.cicloId
        ? String(request.query.cicloId)
        : undefined;
      if (
        cicloId &&
        !cycleBelongsToMunicipality(cicloId, request.user!.municipalityId)
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      const data = request.query.data ? String(request.query.data) : undefined;
      const semana = request.query.semana
        ? String(request.query.semana)
        : undefined;
      const visits = filterAceHistory(
        aceOperations.visitsByAce(aceId, request.user!.municipalityId),
        aceId,
        { cycleId: cicloId, date: data, week: semana },
      );
      const properties = (
        await propertyQueries.list.execute({
          assignedAceId: aceId,
          municipalityId: request.user!.municipalityId,
        })
      ).filter(
        (property) =>
          property.municipalityId === request.user!.municipalityId &&
          resourceInScope(request, property),
      );
      return response.json({
        data: {
          ...summarizePersonalVisitHistory({
            municipalityId: request.user!.municipalityId,
            aceId,
            visits,
            assignedProperties: properties,
          }),
          visitas: visits,
          retornos: aceOperations.returns({
            aceId,
            cicloId,
            municipalityId: request.user!.municipalityId,
          }),
        },
      });
    },
  );
}
