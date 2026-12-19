import { z } from "zod";
import type { Express } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";
import type {
  CreateSanitationOccurrenceInput,
  SanitationStatus,
} from "../../application/sanitation-contracts";

export function registerRoutes(app: Express, context: ApiRouteServices) {
  const {
    aceOperations,
    sanitationOperations,
    territoryReader,
    territoryInScope,
    scopedPropertyIds,
    getScopedProperties,
    visitBelongsToRequest,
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
        (
          await aceOperations.visits({
            municipalityId: request.user!.municipalityId,
          })
        )
          .filter((visit) => propertyIds.has(String(visit.imovelId ?? "")))
          .map((visit) => visit.id),
      );
      return response.json({
        data: (
          await aceOperations.occurrences(
            undefined,
            request.user!.municipalityId,
          )
        ).filter((occurrence) => visitIds.has(String(occurrence.visitId))),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/saneamento",
    requirePermission("territory:read"),
    async (request, response) => {
      const territories = await territoryReader!.listTerritories(
        request.user!.municipalityId,
      );
      const ownedNeighborhoods = new Set(
        (await getScopedProperties(request)).map(
          (property) => property.neighborhood,
        ),
      );
      return response.json({
        data: (
          await sanitationOperations.sanitationRows(
            request.user!.municipalityId,
          )
        ).filter((item) => {
          const territory = territories.find(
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
    async (request, response) => {
      const input = request.body as CreateSanitationOccurrenceInput;
      const territories = await territoryReader!.listTerritories(
        request.user!.municipalityId,
      );
      const territory = territories.find(
        (item) =>
          item.id === input.territorioId &&
          item.municipalityId === request.user!.municipalityId,
      );
      if (!territory || !territoryInScope(request, territory))
        return response
          .status(404)
          .json({ error: "Território não encontrado." });
      const occurrence = await sanitationOperations.createSanitationOccurrence(
        input,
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
    async (request, response) => {
      const municipalityId = request.user!.municipalityId;
      const territories =
        await territoryReader!.listTerritories(municipalityId);
      const occurrence = (
        await sanitationOperations.sanitationRows(request.user!.municipalityId)
      ).find((item) => item.id === request.params.id);
      const territory = occurrence
        ? territories.find(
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
      const updated = await sanitationOperations.updateSanitationStatus(
        String(request.params.id),
        request.user!.municipalityId,
        input.status as SanitationStatus,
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
        data: await aceOperations.occurrences(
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
      const input = request.body as z.infer<typeof occurrenceBodySchema>;
      return response.status(201).json({
        data: await aceOperations.createOccurrence(
          String(request.params.id),
          input,
          request.user!.municipalityId,
        ),
      });
    },
  );
}
