import crypto from "node:crypto";
import type { Express, Request, Response } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";
import type {
  CompleteSampleAnalysisInput,
  CreateExternalSampleInput,
  LaboratorySampleRecord,
  ReceiveSampleInput,
} from "../../application/laboratory-contracts";

export function registerRoutes(app: Express, context: ApiRouteServices) {
  const {
    laboratoryOperations,
    resourceInScope,
    z,
    requirePermission,
    validateBody,
    sampleAnalysisBodySchema,
    sampleReceiptBodySchema,
    sampleResultBodySchema,
  } = context;

  const externalSampleBodySchema = z
    .object({
      codigo: z.string().trim().min(1).max(120),
      visitaId: z.string().trim().min(1).max(120).optional(),
      imovelId: z.string().trim().min(1).max(120).optional(),
      coletadaEm: z.string().datetime().optional(),
      origemSistema: z.string().trim().max(120).optional(),
      observacao: z.string().trim().max(2000).optional(),
      operationUuid: z
        .string()
        .regex(/^[A-Za-z0-9._:-]{1,100}$/)
        .optional(),
    })
    .strict();

  function sampleInScope(sample: LaboratorySampleRecord, request: Request) {
    if (
      String(sample.municipalityId ?? sample.prefeitura_id ?? "") !==
      request.user?.municipalityId
    )
      return false;
    const isExternal =
      sample.origem_externa === true || sample.origemExterna === true;
    if (request.user?.clientType === "INTEGRATION") {
      return isExternal && sample.origem_cliente_id === request.user.clientId;
    }
    const unitId = String(
      sample.unidadeId ?? sample.unidade_responsavel_id ?? "",
    );
    const secretaryId = String(
      sample.secretariaId ?? sample.secretaria_id ?? "",
    );
    const unitIsAuthorized =
      request.user?.isPlatformAdmin === true ||
      (unitId.length > 0 && request.user?.unidadeIds.includes(unitId));
    const secretaryIsAuthorized =
      secretaryId.length > 0 &&
      request.user?.secretariaIds.includes(secretaryId);
    const organizationIsAuthorized = secretaryId
      ? Boolean(
          unitId &&
            secretaryIsAuthorized &&
            resourceInScope(request, {
              municipalityId: request.user?.municipalityId,
              secretariaId: secretaryId,
              unidadeId: unitId,
            }),
        )
      : Boolean(unitIsAuthorized);
    return (
      organizationIsAuthorized &&
      (isExternal || Boolean(sample.visitId ?? sample.visita_id))
    );
  }

  function toLaboratorySampleDto(sample: LaboratorySampleRecord) {
    const rawProperty =
      typeof sample.imovel === "object" && sample.imovel !== null
        ? (sample.imovel as Record<string, unknown>)
        : {};
    const rawResult =
      typeof sample.resultadoDetalhe === "object" &&
      sample.resultadoDetalhe !== null
        ? (sample.resultadoDetalhe as Record<string, unknown>)
        : typeof sample.resultado === "object" && sample.resultado !== null
          ? (sample.resultado as Record<string, unknown>)
          : null;
    const status = String(sample.status ?? sample.estado ?? "COLETADA");
    const normalizedStatus =
      status === "PENDENTE" || status === "COLETADA"
        ? "COLETADA"
        : status === "ANALISADA"
          ? rawResult?.conclusao === "INCONCLUSIVO"
            ? "INCONCLUSIVA"
            : "CONCLUIDA"
          : status;
    const propertyId = String(sample.imovelId ?? sample.imovel_id ?? "");
    const result = rawResult
      ? {
          species: String(
            rawResult.especie ?? rawResult.species ?? "NAO_IDENTIFICADA",
          ),
          phase: String(rawResult.fase ?? rawResult.phase ?? "LARVA"),
          specimenCount: Number(
            rawResult.quantidade ?? rawResult.specimenCount ?? 0,
          ),
          method: String(
            rawResult.metodo ?? rawResult.method ?? "Identificação morfológica",
          ),
          conclusion: String(
            rawResult.conclusao ?? rawResult.conclusion ?? "INCONCLUSIVO",
          ),
          notes: String(
            rawResult.observacao ??
              rawResult.notes ??
              sample.observacaoResultado ??
              "",
          ),
          analyzedBy: String(sample.analistaId ?? sample.analista_id ?? ""),
          completedAt: String(sample.analisadaEm ?? sample.analisada_em ?? ""),
        }
      : null;
    return {
      id: String(sample.id ?? ""),
      municipalityId: String(
        sample.municipalityId ?? sample.prefeitura_id ?? "",
      ),
      code: String(sample.codigo ?? sample.numero_amostra ?? sample.id ?? ""),
      status: normalizedStatus,
      property: {
        id: propertyId,
        localCode: String(rawProperty.localCode ?? propertyId),
        street: String(
          rawProperty.street ?? rawProperty.logradouro ?? "Amostra externa",
        ),
        number: String(rawProperty.number ?? rawProperty.numero ?? "—"),
        block: String(rawProperty.block ?? rawProperty.quarteirao ?? "—"),
        sector: String(rawProperty.sector ?? rawProperty.setor ?? "—"),
      },
      visitId: String(sample.visitId ?? sample.visita_id ?? ""),
      collectedBy: String(
        sample.collectedBy ??
          sample.coletor_nome ??
          sample.coletor_id ??
          "Origem externa",
      ),
      collectedAt: String(
        sample.collectedAt ?? sample.coletada_em ?? sample.coletadaEm ?? "",
      ),
      tubeCount: Math.max(
        1,
        Number(sample.tubeCount ?? sample.quantidadeTubitos ?? 1),
      ),
      sourceDeposit: String(
        sample.sourceDeposit ?? sample.deposito_origem ?? "A1",
      ),
      receivedAt: sample.receivedAt ?? sample.recebida_em ?? null,
      receivedBy: sample.receivedBy ?? sample.recebida_por ?? null,
      analysisStartedAt:
        sample.analysisStartedAt ?? sample.analise_iniciada_em ?? null,
      result,
    };
  }

  const createExternalSample = async (request: Request, response: Response) => {
    const headerUuid = request.header("Idempotency-Key");
    const bodyUuid = (request.body as CreateExternalSampleInput).operationUuid;
    if (headerUuid && bodyUuid && headerUuid !== bodyUuid) {
      return response.status(400).json({
        error: {
          code: "IDEMPOTENCY_KEY_MISMATCH",
          message: "O cabeçalho e o corpo informam chaves diferentes.",
        },
      });
    }
    const operationUuid = headerUuid ?? bodyUuid ?? crypto.randomUUID();
    const result = await laboratoryOperations.createExternalSample(
      request.body as CreateExternalSampleInput,
      request.user!.municipalityId,
      request.user!.id,
      request.user!.clientId,
      operationUuid,
    );
    if (result.outcome === "conflict") {
      return response.status(409).json({
        error: {
          code: "IDEMPOTENCY_CONFLICT",
          message: "Esta chave de operação já foi usada com outros dados.",
        },
      });
    }
    return response.status(result.outcome === "created" ? 201 : 200).json({
      data: result.record,
      idempotentReplay: result.outcome === "replayed",
      message:
        result.outcome === "created"
          ? "Amostra avulsa registrada com sucesso."
          : "Amostra já registrada para esta operação.",
    });
  };

  app.post(
    "/v1/:municipalityId/amostras",
    requirePermission("laboratory:write"),
    validateBody(externalSampleBodySchema, "Dados da amostra inválidos."),
    createExternalSample,
  );
  app.post(
    "/v1/:municipalityId/laboratorio/amostras",
    requirePermission("laboratory:write"),
    validateBody(externalSampleBodySchema, "Dados da amostra inválidos."),
    createExternalSample,
  );

  app.get(
    "/v1/:municipalityId/amostras",
    requirePermission("laboratory:read"),
    async (request, response) => {
      const samples = (
        await laboratoryOperations.samples(request.user!.municipalityId)
      ).filter((sample) => sampleInScope(sample, request));
      return response.json({
        data: samples.map(toLaboratorySampleDto),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/amostras/:id",
    requirePermission("laboratory:read"),
    async (request, response) => {
      const sample = (
        await laboratoryOperations.samples(request.user!.municipalityId)
      ).find(
        (item) => item.id === request.params.id && sampleInScope(item, request),
      );
      if (!sample)
        return response.status(404).json({ error: "Amostra não encontrada" });
      return response.json({ data: toLaboratorySampleDto(sample) });
    },
  );

  app.post(
    "/v1/:municipalityId/amostras/:id/recebimento",
    requirePermission("laboratory:write"),
    validateBody(sampleReceiptBodySchema, "Recebimento de amostra inválido."),
    async (request, response) => {
      const sample = (
        await laboratoryOperations.samples(request.user!.municipalityId)
      ).find(
        (item) => item.id === request.params.id && sampleInScope(item, request),
      );
      if (!sample)
        return response.status(404).json({ error: "Amostra não encontrada." });
      const input = request.body as ReceiveSampleInput;
      const result = await laboratoryOperations.receiveSample(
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
      const sample = (
        await laboratoryOperations.samples(request.user!.municipalityId)
      ).find(
        (item) => item.id === request.params.id && sampleInScope(item, request),
      );
      if (!sample)
        return response.status(404).json({ error: "Amostra não encontrada." });
      const result = await laboratoryOperations.startSampleAnalysis(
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
      const input = request.body as CompleteSampleAnalysisInput;
      const sample = (
        await laboratoryOperations.samples(request.user!.municipalityId)
      ).find(
        (item) => item.id === request.params.id && sampleInScope(item, request),
      );
      if (!sample)
        return response.status(404).json({ error: "Amostra não encontrada" });
      const result = await laboratoryOperations.completeSampleAnalysis(
        sample.id,
        request.user!.municipalityId,
        request.user!.id,
        input,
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
