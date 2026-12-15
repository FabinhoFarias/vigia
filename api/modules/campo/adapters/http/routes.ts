import { z } from "zod";
import type { Express } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";

export function registerRoutes(app: Express, context: ApiRouteServices) {
  const {
    aceOperations,
    catalogData,
    userInScope,
    synchronizationInScope,
    scopedPropertyIds,
    normalizeVisit,
    cycleBelongsToMunicipality,
    propertyBelongsToRequest,
    visitBelongsToRequest,
    crypto,
    requirePermission,
    validateBody,
    attachmentBodySchema,
    manualFormBodySchema,
    returnBodySchema,
    synchronizationBodySchema,
    visitBodySchema,
  } = context;

  app.post(
    "/v1/:municipalityId/visitas",
    requirePermission("visits:write"),
    validateBody(visitBodySchema, "Ficha de visita inválida."),
    async (request, response) => {
      const canonicalPropertyId = context.normalizePropertyReference(
        String(request.body?.imovelId ?? ""),
      );
      const property = await propertyBelongsToRequest(
        canonicalPropertyId,
        request,
      );
      if (!property)
        return response.status(404).json({ error: "Imóvel não encontrado" });
      const cycleId = context.resolveCycleId(
        context.normalizeCycleId(String(request.body?.cicloId ?? "")),
        request.user!.municipalityId,
      );
      if (
        !cycleId ||
        !cycleBelongsToMunicipality(cycleId, request.user!.municipalityId)
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      const headerKey = request.header("Idempotency-Key");
      const bodyKey = request.body.operationUuid as string | undefined;
      if (headerKey && !/^[A-Za-z0-9._:-]{1,100}$/.test(headerKey))
        return response.status(400).json({
          error: {
            code: "IDEMPOTENCY_KEY_INVALID",
            message: "A chave de idempotência tem formato inválido.",
          },
        });
      if (headerKey && bodyKey && headerKey !== bodyKey)
        return response.status(400).json({
          error: {
            code: "IDEMPOTENCY_KEY_MISMATCH",
            message: "O cabeçalho e o corpo informam chaves diferentes.",
          },
        });
      const operationUuid = headerKey ?? bodyKey ?? crypto.randomUUID();
      const result = aceOperations.createVisit(
        {
          ...request.body,
          imovelId: property.id,
          cicloId: cycleId,
          operationUuid,
        },
        request.user!.id,
        request.user!.municipalityId,
        operationUuid,
      );
      if (result.outcome === "conflict")
        return response.status(409).json({
          error: {
            code: "IDEMPOTENCY_CONFLICT",
            message:
              "Esta chave de operação já foi usada com outro conteúdo ou usuário.",
          },
        });
      if (result.outcome === "created")
        await context.domainEventBus?.publish({
          eventId: crypto.randomUUID(),
          eventName: "VisitRecorded",
          occurredAt: new Date().toISOString(),
          plataformaId: request.tenantContext?.plataformaId ?? "",
          prefeituraId: request.user!.municipalityId,
          payload: {
            cycleId,
            municipalityId: request.user!.municipalityId,
            visitId: result.record.id,
          },
        });
      return response.status(result.outcome === "created" ? 201 : 200).json({
        data: result.record,
        idempotentReplay: result.outcome === "replayed",
      });
    },
  );

  app.get(
    "/v1/:municipalityId/visitas",
    requirePermission("visits:read"),
    async (request, response) => {
      const cicloId = request.query.cicloId
        ? String(request.query.cicloId)
        : undefined;
      if (
        cicloId &&
        !cycleBelongsToMunicipality(cicloId, request.user!.municipalityId)
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      const requestedAceId = request.query.aceId
        ? String(request.query.aceId)
        : undefined;
      if (
        request.user?.role !== "AGENTE_CAMPO" &&
        requestedAceId &&
        !catalogData.usuarios.some(
          (user) =>
            user.id === requestedAceId &&
            user.funcao === "CAMPO" &&
            userInScope(request, user),
        )
      )
        return response.status(404).json({ error: "ACE não encontrado" });
      const propertyIds = await scopedPropertyIds(request);
      const cycleVisits = context.visitsInCycle(
        aceOperations.visits({
          aceId:
            request.user?.role === "AGENTE_CAMPO"
              ? request.user.id
              : requestedAceId,
          propertyId: request.query.imovelId
            ? String(request.query.imovelId)
            : undefined,
          municipalityId: request.user!.municipalityId,
        }),
        request.user!.municipalityId,
        cicloId,
      );
      return response.json({
        data: cycleVisits
          .filter(
            (visit) =>
              propertyIds.has(String(visit.imovelId ?? "")) &&
              (request.user?.role !== "AGENTE_CAMPO" ||
                visit.aceId === request.user.id),
          )
          .map((visit) => normalizeVisit(visit)),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/visitas/:id",
    requirePermission("visits:read"),
    async (request, response) => {
      const visit = await visitBelongsToRequest(
        String(request.params.id),
        request,
      );
      if (!visit)
        return response.status(404).json({ error: "Visita não encontrada" });
      return response.json({ data: normalizeVisit(visit) });
    },
  );

  app.post(
    "/v1/:municipalityId/visitas/:id/anexos",
    requirePermission("visits:write"),
    validateBody(attachmentBodySchema, "Anexo inválido."),
    async (request, response) => {
      const visit = await visitBelongsToRequest(
        String(request.params.id),
        request,
      );
      if (!visit)
        return response.status(404).json({ error: "Visita não encontrada" });
      const input = request.body as z.infer<typeof attachmentBodySchema>;
      const extensionByMime = {
        "image/jpeg": [".jpg", ".jpeg"],
        "image/png": [".png"],
        "image/webp": [".webp"],
      } as const;
      const lowerName = input.nome.toLocaleLowerCase("pt-BR");
      if (
        !extensionByMime[input.tipoMime].some((extension) =>
          lowerName.endsWith(extension),
        )
      )
        return response.status(400).json({
          error: {
            code: "ATTACHMENT_TYPE_MISMATCH",
            message:
              "A extensão do arquivo não corresponde ao tipo de imagem informado.",
          },
        });
      const attachment = aceOperations.createAttachment(
        String(request.params.id),
        {
          nome: input.nome,
          tipoMime: input.tipoMime,
          tamanhoBytes: input.tamanhoBytes,
          descricao: input.descricao,
          userId: request.user!.id,
          uploadedAt: new Date().toISOString(),
        },
        request.user!.municipalityId,
      );
      return response.status(201).json({
        data: attachment,
      });
    },
  );

  app.get(
    "/v1/:municipalityId/visitas/:id/anexos",
    requirePermission("visits:read"),
    async (request, response) => {
      const visit = await visitBelongsToRequest(
        String(request.params.id),
        request,
      );
      if (!visit)
        return response.status(404).json({ error: "Visita não encontrada" });
      return response.json({
        data: aceOperations.attachments(
          String(request.params.id),
          request.user!.municipalityId,
        ),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/retornos",
    requirePermission("visits:read"),
    async (request, response) => {
      const cicloId = request.query.cicloId
        ? String(request.query.cicloId)
        : undefined;
      if (
        cicloId &&
        !cycleBelongsToMunicipality(cicloId, request.user!.municipalityId)
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      const propertyIds = await scopedPropertyIds(request);
      const aceId =
        request.user?.role === "AGENTE_CAMPO"
          ? request.user.id
          : request.query.aceId
            ? String(request.query.aceId)
            : undefined;
      if (
        aceId &&
        !catalogData.usuarios.some(
          (user) => user.id === aceId && userInScope(request, user),
        )
      )
        return response.status(404).json({ error: "ACE não encontrado" });
      return response.json({
        data: aceOperations
          .returns({
            aceId,
            propertyId: request.query.imovelId
              ? String(request.query.imovelId)
              : undefined,
            cicloId,
            municipalityId: request.user!.municipalityId,
          })
          .filter((item) => propertyIds.has(String(item.imovelId))),
      });
    },
  );

  app.post(
    "/v1/:municipalityId/retornos",
    requirePermission("visits:write"),
    validateBody(returnBodySchema, "Retorno inválido."),
    async (request, response) => {
      const property = await propertyBelongsToRequest(
        request.body?.imovelId,
        request,
      );
      if (!property)
        return response.status(404).json({ error: "Imóvel não encontrado" });
      const cycleId = String(request.body?.cicloId ?? "");
      if (!cycleBelongsToMunicipality(cycleId, request.user!.municipalityId))
        return response.status(404).json({ error: "Ciclo não encontrado" });
      return response.status(201).json({
        data: aceOperations.createReturn(
          { ...request.body, imovelId: property.id, cicloId: cycleId },
          request.user!.id,
          request.user!.municipalityId,
        ),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/imoveis/:id/visitas",
    requirePermission("visits:read"),
    async (request, response) => {
      const property = await propertyBelongsToRequest(
        request.params.id,
        request,
      );
      if (!property)
        return response.status(404).json({ error: "Imóvel não encontrado" });
      return response.json({
        data: aceOperations
          .visitsByProperty(property.id, request.user!.municipalityId)
          .map((visit) => normalizeVisit(visit)),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/imoveis/:id/retornos",
    requirePermission("visits:read"),
    async (request, response) => {
      const property = await propertyBelongsToRequest(
        request.params.id,
        request,
      );
      if (!property)
        return response.status(404).json({ error: "Imóvel não encontrado" });
      return response.json({
        data: aceOperations.returns({
          propertyId: property.id,
          municipalityId: request.user!.municipalityId,
        }),
      });
    },
  );

  app.post(
    "/v1/:municipalityId/sincronizacao",
    requirePermission("visits:write"),
    validateBody(
      synchronizationBodySchema,
      "Operação de sincronização inválida.",
    ),
    async (request, response) => {
      const headerKey = request.header("Idempotency-Key");
      const bodyKey = request.body.operationUuid as string | undefined;
      if (headerKey && !/^[A-Za-z0-9._:-]{1,100}$/.test(headerKey))
        return response.status(400).json({
          error: {
            code: "IDEMPOTENCY_KEY_INVALID",
            message: "A chave de idempotência tem formato inválido.",
          },
        });
      if (headerKey && bodyKey && headerKey !== bodyKey)
        return response.status(400).json({
          error: {
            code: "IDEMPOTENCY_KEY_MISMATCH",
            message: "O cabeçalho e o corpo informam chaves diferentes.",
          },
        });
      const operationUuid = headerKey ?? bodyKey ?? crypto.randomUUID();
      const result = aceOperations.synchronize(
        operationUuid,
        {
          ...request.body,
          userId: request.user!.id,
          secretariaIds: request.user!.secretariaIds,
          unidadeIds: request.user!.unidadeIds,
        },
        request.user!.municipalityId,
      );
      if (result.outcome === "conflict")
        return response.status(409).json({
          error: {
            code: "IDEMPOTENCY_CONFLICT",
            message:
              "Esta chave de operação já foi usada com outro conteúdo ou usuário.",
          },
        });
      if (result.outcome === "created") {
        const cycleId = String(
          request.body.cicloId ?? request.body.cycleId ?? "",
        );
        await context.domainEventBus?.publish({
          eventId: crypto.randomUUID(),
          eventName: "SyncBatchCompleted",
          occurredAt: new Date().toISOString(),
          plataformaId: request.tenantContext?.plataformaId ?? "",
          prefeituraId: request.user!.municipalityId,
          payload: { ...(cycleId ? { cycleId } : {}), operationUuid },
        });
      }
      return response.status(result.outcome === "created" ? 201 : 200).json({
        data: result.record,
        idempotentReplay: result.outcome === "replayed",
      });
    },
  );

  app.get(
    "/v1/:municipalityId/sincronizacao/:operationUuid",
    requirePermission("visits:read"),
    (request, response) => {
      const record = aceOperations.synchronization(
        String(request.params.operationUuid),
        request.user!.municipalityId,
      );
      if (!synchronizationInScope(request, record))
        return response.status(404).json({ error: "Operação não encontrada" });
      return response.json({ data: record });
    },
  );

  app.get(
    "/v1/:municipalityId/sincronizacao",
    requirePermission("visits:read"),
    (request, response) =>
      response.json({
        data: aceOperations
          .synchronizations(request.user!.municipalityId)
          .filter((record) => synchronizationInScope(request, record)),
        municipalityId: request.user!.municipalityId,
      }),
  );

  app.get(
    "/v1/:municipalityId/fichas-manuais",
    requirePermission("visits:read"),
    async (request, response) => {
      const propertyIds = await scopedPropertyIds(request);
      return response.json({
        data: aceOperations
          .visits({ municipalityId: request.user!.municipalityId })
          .filter(
            (visit) =>
              visit.origemRegistro === "PAPEL" &&
              propertyIds.has(String(visit.imovelId ?? "")),
          ),
        municipalityId: request.user!.municipalityId,
      });
    },
  );

  app.post(
    "/v1/:municipalityId/fichas-manuais",
    requirePermission("visits:write"),
    validateBody(manualFormBodySchema, "Ficha manual inválida."),
    async (request, response) => {
      const input = request.body as z.infer<typeof manualFormBodySchema>;
      const ace = catalogData.usuarios.find(
        (user) =>
          user.id === input.aceId &&
          user.funcao === "CAMPO" &&
          userInScope(request, user),
      );
      if (!ace)
        return response.status(404).json({ error: "ACE não encontrado." });
      const property = await propertyBelongsToRequest(input.imovelId, request);
      if (!property)
        return response.status(404).json({ error: "Imóvel não encontrado." });
      if (
        !cycleBelongsToMunicipality(input.cicloId, request.user!.municipalityId)
      )
        return response.status(404).json({ error: "Ciclo não encontrado." });
      const operationUuid = input.operationUuid ?? crypto.randomUUID();
      const result = aceOperations.createVisit(
        {
          ...input,
          imovelId: property.id,
          aceId: ace.id,
          registradoPorId: request.user!.id,
          origemRegistro: "PAPEL",
          operationUuid,
        },
        ace.id,
        request.user!.municipalityId,
        operationUuid,
      );
      if (result.outcome === "conflict")
        return response.status(409).json({
          error: {
            code: "IDEMPOTENCY_CONFLICT",
            message: "A operação já foi registrada com outro conteúdo.",
          },
        });
      return response.status(result.outcome === "created" ? 201 : 200).json({
        data: result.record,
        idempotentReplay: result.outcome === "replayed",
      });
    },
  );
}
