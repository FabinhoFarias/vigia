import { z } from "zod";
import type { Express } from "express";
import type { ApiRouteServices } from "../../../../core/adapters/http/module-route-services";

export function registerRoutes(app: Express, context: ApiRouteServices) {
  const {
    aceOperations,
    workflowOperations,
    catalogData,
    territoryInScope,
    scopedPropertyIds,
    getScopedProperties,
    visitBelongsToRequest,
    z,
    requirePermission,
    validateBody,
    occurrenceBodySchema,
    sanitationBodySchema,
    sanitationStatusBodySchema,
  } = context;

  app.get(
    "/v1/:municipalityId/ocorrencias",
    requirePermission("visits:read"),
    async (request, response) => {
      const propertyIds = await scopedPropertyIds(request);
      const visitIds = new Set(
        aceOperations
          .visits({ municipalityId: request.user!.municipalityId })
          .filter((visit) => propertyIds.has(String(visit.imovelId ?? "")))
          .map((visit) => visit.id),
      );
      return response.json({
        data: aceOperations
          .occurrences(undefined, request.user!.municipalityId)
          .filter((occurrence) => visitIds.has(String(occurrence.visitId))),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/saneamento",
    requirePermission("territory:read"),
    async (request, response) => {
      const ownedNeighborhoods = new Set(
        (await getScopedProperties(request)).map(
          (property) => property.neighborhood,
        ),
      );
      return response.json({
        data: workflowOperations
          .sanitationRows(request.user!.municipalityId)
          .filter((item) => {
            const territory = catalogData.territorios.find(
              (candidate) =>
                candidate.municipalityId === item.municipalityId &&
                candidate.nome === item.bairro,
            );
            return Boolean(
              territory &&
                territoryInScope(request, territory) &&
                (request.user?.role !== "AGENTE_CAMPO" ||
                  ownedNeighborhoods.has(String(item.bairro))),
            );
          }),
      });
    },
  );

  app.post(
    "/v1/:municipalityId/saneamento",
    requirePermission("territory:manage"),
    validateBody(sanitationBodySchema, "Ocorrência ambiental inválida."),
    (request, response) => {
      const input = request.body as z.infer<typeof sanitationBodySchema>;
      const territory = catalogData.territorios.find(
        (item) =>
          item.id === input.territorioId &&
          item.municipalityId === request.user!.municipalityId,
      );
      if (!territory || !territoryInScope(request, territory))
        return response
          .status(404)
          .json({ error: "Território não encontrado." });
      const occurrence = workflowOperations.createSanitationOccurrence(
        { ...input, bairro: territory.nome },
        request.user!.municipalityId,
        request.user!.id,
        territory,
      );
      return response.status(201).json({ data: occurrence });
    },
  );

  app.patch(
    "/v1/:municipalityId/saneamento/:id/status",
    requirePermission("territory:manage"),
    validateBody(
      sanitationStatusBodySchema,
      "Atualização de ocorrência inválida.",
    ),
    (request, response) => {
      const occurrence = workflowOperations
        .sanitationRows(request.user!.municipalityId)
        .find((item) => item.id === request.params.id);
      const territory = occurrence
        ? catalogData.territorios.find(
            (item) =>
              item.municipalityId === occurrence.municipalityId &&
              item.nome === occurrence.bairro,
          )
        : undefined;
      if (!occurrence || !territory || !territoryInScope(request, territory))
        return response
          .status(404)
          .json({ error: "Ocorrência não encontrada." });
      const input = request.body as z.infer<typeof sanitationStatusBodySchema>;
      const updated = workflowOperations.updateSanitationStatus(
        String(request.params.id),
        request.user!.municipalityId,
        input.status,
        request.user!.id,
        input.observacao,
      );
      return response.json({ data: updated });
    },
  );

  app.get(
    "/v1/:municipalityId/visitas/:id/ocorrencias",
    requirePermission("visits:read"),
    async (request, response) => {
      const visit = await visitBelongsToRequest(
        String(request.params.id),
        request,
      );
      if (!visit)
        return response.status(404).json({ error: "Visita não encontrada" });
      return response.json({
        data: aceOperations.occurrences(
          String(request.params.id),
          request.user!.municipalityId,
        ),
      });
    },
  );

  app.post(
    "/v1/:municipalityId/visitas/:id/ocorrencias",
    requirePermission("visits:write"),
    validateBody(occurrenceBodySchema, "Ocorrência inválida."),
    async (request, response) => {
      const visit = await visitBelongsToRequest(
        String(request.params.id),
        request,
      );
      if (!visit)
        return response.status(404).json({ error: "Visita não encontrada" });
      return response.status(201).json({
        data: aceOperations.createOccurrence(
          String(request.params.id),
          request.body,
          request.user!.municipalityId,
        ),
      });
    },
  );
}
