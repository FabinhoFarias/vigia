import { z } from "zod";
import type { Express } from "express";
import type { ApiRouteServices } from "../../../../core/adapters/http/module-route-services";

export function registerRoutes(app: Express, context: ApiRouteServices) {
  const {
    municipalCatalog,
    workflowOperations,
    catalogData,
    userInScope,
    territoryInScope,
    cycleBelongsToMunicipality,
    z,
    requirePermission,
    validateBody,
    cycleActionBodySchema,
    cycleBodySchema,
  } = context;

  app.get(
    "/v1/:municipalityId/ciclos",
    requirePermission("planning:read"),
    (request, response) =>
      response.json({
        data: catalogData.ciclos.filter(
          (cycle) => cycle.municipalityId === request.user!.municipalityId,
        ),
      }),
  );

  app.get(
    "/v1/:municipalityId/planejamento/ciclos",
    requirePermission("planning:read"),
    (request, response) => {
      const requestedYear = Number(
        request.query.ano ?? new Date().getFullYear(),
      );
      if (
        !Number.isInteger(requestedYear) ||
        requestedYear < 2000 ||
        requestedYear > 2100
      ) {
        return response.status(400).json({
          error: { code: "INVALID_YEAR", message: "Informe um ano válido." },
        });
      }

      const municipalityId = request.user!.municipalityId;
      const cycles = municipalCatalog.ensureCyclesForYear(
        municipalityId,
        requestedYear,
      );
      return response.json({ data: cycles });
    },
  );

  app.get(
    "/v1/:municipalityId/planejamento/ciclos/:id/acoes",
    requirePermission("planning:read"),
    (request, response) => {
      const cycleId = String(request.params.id);
      if (!cycleBelongsToMunicipality(cycleId, request.user!.municipalityId))
        return response.status(404).json({ error: "Ciclo não encontrado" });
      return response.json({
        data: workflowOperations.cycleActions(
          cycleId,
          request.user!.municipalityId,
        ),
        cicloId: cycleId,
        municipalityId: request.user!.municipalityId,
      });
    },
  );

  app.post(
    "/v1/:municipalityId/planejamento/ciclos",
    requirePermission("planning:manage"),
    validateBody(cycleBodySchema, "Ciclo inválido."),
    (request, response) => {
      const input = request.body as z.infer<typeof cycleBodySchema>;
      if (input.fim < input.inicio)
        return response.status(400).json({
          error: {
            code: "INVALID_DATE_RANGE",
            message: "O fim deve ser posterior ao início.",
          },
        });
      const cycle = workflowOperations.createCycle(
        input,
        request.user!.municipalityId,
        request.user!.id,
      );
      return response.status(201).json({ data: cycle });
    },
  );

  app.patch(
    "/v1/:municipalityId/planejamento/ciclos/:id",
    requirePermission("planning:manage"),
    validateBody(cycleBodySchema.partial(), "Atualização de ciclo inválida."),
    (request, response) => {
      const cycle = workflowOperations.updateCycle(
        String(request.params.id),
        request.body as Record<string, unknown>,
        request.user!.municipalityId,
      );
      if (!cycle)
        return response
          .status(404)
          .json({ error: "Ciclo não encontrado ou encerrado." });
      return response.json({ data: cycle });
    },
  );

  app.post(
    "/v1/:municipalityId/planejamento/ciclos/:id/publicar",
    requirePermission("planning:manage"),
    (request, response) => {
      const cycle = workflowOperations.publishCycle(
        String(request.params.id),
        request.user!.municipalityId,
      );
      if (!cycle)
        return response
          .status(404)
          .json({ error: "Ciclo não encontrado ou encerrado." });
      return response.json({ data: cycle });
    },
  );

  app.post(
    "/v1/:municipalityId/planejamento/ciclos/:id/acoes",
    requirePermission("planning:manage"),
    validateBody(cycleActionBodySchema, "Ação de ciclo inválida."),
    (request, response) => {
      const cycleId = String(request.params.id);
      const municipalityId = request.user!.municipalityId;
      if (!cycleBelongsToMunicipality(cycleId, municipalityId))
        return response.status(404).json({ error: "Ciclo não encontrado." });
      const input = request.body as z.infer<typeof cycleActionBodySchema>;
      const territoryId = input.territorioId ?? input.bairroId;
      const territory = territoryId
        ? catalogData.territorios.find(
            (item) =>
              item.id === territoryId && item.municipalityId === municipalityId,
          )
        : undefined;
      const ace = input.aceId
        ? catalogData.usuarios.find(
            (item) =>
              item.id === input.aceId &&
              item.funcao === "CAMPO" &&
              userInScope(request, item),
          )
        : undefined;
      if (
        (territoryId &&
          (!territory || !territoryInScope(request, territory))) ||
        (input.aceId && !ace)
      )
        return response
          .status(404)
          .json({ error: "Território ou ACE não encontrado." });
      const action = workflowOperations.addCycleAction(
        cycleId,
        input,
        municipalityId,
        request.user!.id,
      );
      return response.status(201).json({ data: action });
    },
  );
}
