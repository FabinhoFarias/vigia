import { z } from "zod";
import type { Express } from "express";
import type { ApiRouteContext } from "./route-context";

export function registerRoutes(app: Express, context: ApiRouteContext) {
  const {
    workflowOperations,
    catalogData,
    scopedPropertyIds,
    sampleDto,
    z,
    requirePermission,
    validateBody,
    sampleAnalysisBodySchema,
    sampleReceiptBodySchema,
    sampleResultBodySchema,
  } = context;

  app.get(
    "/v1/:municipalityId/amostras",
    requirePermission("laboratory:read"),
    async (request, response) => {
      const propertyIds = await scopedPropertyIds(request);
      const samples = catalogData.amostras.filter(
        (sample) =>
          sample.municipalityId === request.user!.municipalityId &&
          propertyIds.has(sample.imovelId),
      );
      const data = [];
      for (const sample of samples) {
        const dto = await sampleDto(request, sample);
        if (dto) data.push(dto);
      }
      return response.json({
        data,
      });
    },
  );

  app.get(
    "/v1/:municipalityId/amostras/:id",
    requirePermission("laboratory:read"),
    async (request, response) => {
      const propertyIds = await scopedPropertyIds(request);
      const sample = catalogData.amostras.find(
        (item) =>
          item.id === request.params.id &&
          item.municipalityId === request.user!.municipalityId &&
          propertyIds.has(item.imovelId),
      );
      if (!sample)
        return response.status(404).json({ error: "Amostra não encontrada" });
      const data = await sampleDto(request, sample);
      if (!data)
        return response.status(404).json({ error: "Amostra não encontrada" });
      return response.json({ data });
    },
  );

  app.post(
    "/v1/:municipalityId/amostras/:id/recebimento",
    requirePermission("laboratory:write"),
    validateBody(sampleReceiptBodySchema, "Recebimento de amostra inválido."),
    async (request, response) => {
      const propertyIds = await scopedPropertyIds(request);
      const sample = catalogData.amostras.find(
        (item) =>
          item.id === request.params.id &&
          item.municipalityId === request.user!.municipalityId &&
          propertyIds.has(item.imovelId),
      );
      if (!sample)
        return response.status(404).json({ error: "Amostra não encontrada." });
      const input = request.body as z.infer<typeof sampleReceiptBodySchema>;
      const result = workflowOperations.receiveSample(
        sample.id,
        request.user!.municipalityId,
        request.user!.id,
        input,
      );
      if (!result)
        return response.status(409).json({
          error: {
            code: "INVALID_SAMPLE_STATE",
            message: "A amostra não pode ser recebida neste estado.",
          },
        });
      return response.json({ data: result });
    },
  );

  app.post(
    "/v1/:municipalityId/amostras/:id/analise",
    requirePermission("laboratory:write"),
    validateBody(sampleAnalysisBodySchema, "Início da análise inválido."),
    async (request, response) => {
      const propertyIds = await scopedPropertyIds(request);
      const sample = catalogData.amostras.find(
        (item) =>
          item.id === request.params.id &&
          item.municipalityId === request.user!.municipalityId &&
          propertyIds.has(item.imovelId),
      );
      if (!sample)
        return response.status(404).json({ error: "Amostra não encontrada." });
      const result = workflowOperations.startSampleAnalysis(
        sample.id,
        request.user!.municipalityId,
        request.user!.id,
      );
      if (!result)
        return response.status(409).json({
          error: {
            code: "INVALID_SAMPLE_STATE",
            message: "A amostra precisa ser recebida antes da análise.",
          },
        });
      return response.json({ data: result });
    },
  );

  app.post(
    "/v1/:municipalityId/amostras/:id/resultado",
    requirePermission("laboratory:write"),
    validateBody(sampleResultBodySchema, "Resultado laboratorial inválido."),
    async (request, response) => {
      const input = request.body as z.infer<typeof sampleResultBodySchema>;
      const propertyIds = await scopedPropertyIds(request);
      const sample = catalogData.amostras.find(
        (item) =>
          item.id === request.params.id &&
          item.municipalityId === request.user!.municipalityId &&
          propertyIds.has(item.imovelId),
      );
      if (!sample)
        return response.status(404).json({ error: "Amostra não encontrada" });
      const result = workflowOperations.completeSampleAnalysis(
        sample.id,
        request.user!.municipalityId,
        request.user!.id,
        { resultado: input.resultado, observacaoResultado: input.observacao },
      );
      if (!result)
        return response.status(409).json({
          error: {
            code: "INVALID_SAMPLE_STATE",
            message: "A amostra não pode ser finalizada neste estado.",
          },
        });
      return response.status(201).json({
        data: { amostraId: sample.id, ...result, origem: "MOCK" },
      });
    },
  );
}
