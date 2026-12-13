import { z } from "zod";
import type { Express } from "express";
import type { ApiRouteServices } from "../../../../core/adapters/http/module-route-services";

export function registerRoutes(app: Express, context: ApiRouteServices) {
  const {
    aceOperations,
    workflowOperations,
    catalogData,
    resourceInScope,
    scopedPropertyIds,
    z,
    requirePermission,
    validateBody,
    stockMovementBodySchema,
  } = context;

  app.get(
    "/v1/:municipalityId/estoque",
    requirePermission("stock:read"),
    (request, response) =>
      response.json({
        data: catalogData.estoque.filter(
          (item) =>
            item.municipalityId === request.user!.municipalityId &&
            resourceInScope(request, item),
        ),
      }),
  );

  app.get(
    "/v1/:municipalityId/estoque/movimentacoes",
    requirePermission("stock:read"),
    (request, response) =>
      response.json({
        data: workflowOperations
          .stockMovements(request.user!.municipalityId)
          .filter((row) =>
            resourceInScope(request, {
              secretariaId: String(row.secretariaId ?? ""),
              unidadeId: String(row.unidadeId ?? ""),
            }),
          ),
        municipalityId: request.user!.municipalityId,
      }),
  );

  app.post(
    "/v1/:municipalityId/estoque/movimentacoes",
    requirePermission("stock:manage"),
    validateBody(stockMovementBodySchema, "Movimentação de estoque inválida."),
    (request, response) => {
      const input = request.body as z.infer<typeof stockMovementBodySchema>;
      const product = catalogData.estoque.find(
        (item) =>
          item.id === input.produtoId &&
          item.municipalityId === request.user!.municipalityId &&
          resourceInScope(request, item),
      );
      if (!product)
        return response.status(404).json({ error: "Produto não encontrado." });
      const movement = workflowOperations.recordStockMovement(
        { ...product },
        input,
        request.user!.municipalityId,
        request.user!.id,
      );
      if (!movement)
        return response.status(409).json({
          error: {
            code: "INSUFFICIENT_STOCK",
            message: "A movimentação deixaria o saldo abaixo de zero.",
          },
        });
      return response.status(201).json({ data: movement });
    },
  );

  app.get(
    "/v1/:municipalityId/estoque/consumo",
    requirePermission("stock:read"),
    async (request, response) => {
      const propertyIds = await scopedPropertyIds(request);
      return response.json({
        data: aceOperations
          .visits({ municipalityId: request.user!.municipalityId })
          .filter(
            (visit) =>
              (propertyIds.has(String(visit.imovelId ?? "")) &&
                Number(visit.larvicida1Quantidade ?? 0) > 0) ||
              (propertyIds.has(String(visit.imovelId ?? "")) &&
                Number(visit.larvicida2Quantidade ?? 0) > 0),
          )
          .map((visit) => ({
            municipalityId: request.user!.municipalityId,
            visitaId: visit.id,
            imovelId: visit.imovelId,
            aceId: visit.aceId,
            larvicida1Tipo: visit.larvicida1Tipo ?? "",
            larvicida1Quantidade: Number(visit.larvicida1Quantidade ?? 0),
            larvicida2Tipo: visit.larvicida2Tipo ?? "",
            larvicida2Quantidade: Number(visit.larvicida2Quantidade ?? 0),
          })),
      });
    },
  );
}
