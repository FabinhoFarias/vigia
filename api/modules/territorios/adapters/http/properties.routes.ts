import type { Express, Request, Response } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";

export function registerPropertiesRoutes(
  app: Express,
  context: ApiRouteServices,
) {
  const {
    propertyQueries,
    territoryReader,
    organizationDirectory,
    resourceInScope,
    userInScope,
    normalizeVisit,
    visitIndexByPropertyAndCycle,
    latestVisitIndexByProperty,
    projectTerritoryProperty,
    requirePermission,
    residentPrivacyOperations,
  } = context;

  app.get(
    "/v1/:municipalityId/imoveis",
    requirePermission("visits:read"),
    async (request: Request, response: Response) => {
      const block = request.query.quarteirao
        ? Number(request.query.quarteirao)
        : undefined;
      const result = (
        await propertyQueries.list.execute({
          search: String(request.query.busca ?? ""),
          block: Number.isFinite(block) ? block : undefined,
          municipalityId: request.user!.municipalityId,
          assignedAceId:
            request.user?.role === "AGENTE_CAMPO"
              ? request.user.id
              : request.query.aceId
                ? String(request.query.aceId)
                : undefined,
        })
      ).filter(
        (property) =>
          property.municipalityId === request.user!.municipalityId &&
          resourceInScope(request, property),
      );
      const hasPagination =
        request.query.page !== undefined || request.query.limit !== undefined;
      const requestedPage = Number(request.query.page ?? 1);
      const requestedLimit = Number(request.query.limit ?? result.length);
      const page = Number.isFinite(requestedPage)
        ? Math.max(1, Math.floor(requestedPage))
        : 1;
      const limit = Number.isFinite(requestedLimit)
        ? Math.min(2000, Math.max(10, Math.floor(requestedLimit)))
        : result.length;
      const pageItems = hasPagination
        ? result.slice((page - 1) * limit, page * limit)
        : result;
      const territories = await territoryReader!.listTerritories(
        request.user!.municipalityId,
      );
      const [visitsByCycle, latestVisits] = await Promise.all([
        visitIndexByPropertyAndCycle(request.user!.municipalityId),
        latestVisitIndexByProperty(request.user!.municipalityId),
      ]);
      response.setHeader("X-Total-Count", String(result.length));
      response.setHeader("X-Page", String(page));
      response.setHeader("X-Page-Size", String(limit));
      return response.json({
        data: pageItems.map((property) =>
          projectTerritoryProperty(property, {
            zone: territories.find(
              (territory) =>
                territory.nome === property.neighborhood &&
                territory.municipalityId === request.user!.municipalityId,
            )?.zona,
            visitsByCycle: visitsByCycle.get(property.id) ?? {},
            latestVisit: normalizeVisit(latestVisits.get(property.id) ?? null),
          }),
        ),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/imoveis/:id",
    requirePermission("visits:read"),
    async (request, response) => {
      const property = await propertyQueries.get.execute(
        context.normalizePropertyReference(String(request.params.id)),
        request.user!.municipalityId,
      );
      if (
        !property ||
        property.municipalityId !== request.user!.municipalityId ||
        !resourceInScope(request, property)
      )
        return response.status(404).json({ error: "Imóvel não encontrado" });
      if (
        request.user?.role === "AGENTE_CAMPO" &&
        property.assignedAceId !== request.user.id
      ) {
        return response.status(404).json({ error: "Imóvel não encontrado" });
      }
      const [territories, visitsByCycle, latestVisits] = await Promise.all([
        territoryReader!.listTerritories(request.user!.municipalityId),
        visitIndexByPropertyAndCycle(request.user!.municipalityId),
        latestVisitIndexByProperty(request.user!.municipalityId),
      ]);
      const propertyDto = projectTerritoryProperty(property, {
        zone: territories.find(
          (territory) =>
            territory.nome === property.neighborhood &&
            territory.municipalityId === request.user!.municipalityId,
        )?.zona,
        visitsByCycle: visitsByCycle.get(property.id) ?? {},
        latestVisit: normalizeVisit(latestVisits.get(property.id) ?? null),
      });
      let residentPresentation: Record<string, unknown> = {
        exibirDadosMoradorParaAce: false,
        mascararCpfParaAce: true,
        moradoresResponsaveis: [],
        moradorResponsavel: {
          statusVinculoAps: "INDISPONIVEL",
          visivel: false,
          motivoOcultacao: "POLITICA_MUNICIPAL",
        },
      };
      if (residentPrivacyOperations) {
        const injectedTime =
          process.env.NODE_ENV !== "production" &&
          typeof request.query.now === "string"
            ? new Date(request.query.now)
            : new Date();
        try {
          residentPresentation =
            await residentPrivacyOperations.presentForProperty({
              propertyId: property.id,
              municipalityId: request.user!.municipalityId,
              actorId: request.user!.id,
              role: request.user!.role,
              canViewResidentData:
                request.user!.role === "AGENTE_CAMPO" &&
                property.assignedAceId === request.user!.id,
              nowDate: injectedTime,
            });
        } catch (error) {
          if (
            error instanceof Error &&
            "code" in error &&
            error.code === "ACCESS_OUTSIDE_WORK_HOURS"
          ) {
            // Local demonstrations may happen outside the configured shift.
            // Keep resident data hidden while allowing the ACE to open the visit form.
            if (process.env.NODE_ENV === "development") {
              residentPresentation = {
                exibirDadosMoradorParaAce: true,
                mascararCpfParaAce: true,
                moradoresResponsaveis: [],
                fonteDadosMoradores: "Atenção Básica — demonstração mock",
                fonteAtualizadaEm: null,
                consultadoEm: Number.isNaN(injectedTime.getTime())
                  ? new Date().toISOString()
                  : injectedTime.toISOString(),
                dadosDemonstrativos: true,
                atualizacaoFonte: "NAO_INFORMADA",
                statusConsultaMoradores: "ACESSO_NEGADO",
                moradorResponsavel: {
                  statusVinculoAps: "INDISPONIVEL",
                  visivel: false,
                  motivoOcultacao: "FORA_DO_EXPEDIENTE",
                },
              };
            } else {
              return response.status(403).json({
                error: {
                  code: "ACCESS_OUTSIDE_WORK_HOURS",
                  message:
                    "A consulta de dados pessoais está fora do expediente autorizado.",
                },
              });
            }
          } else {
            throw error;
          }
        }
      }
      return response.json({
        data: { ...propertyDto, ...residentPresentation },
      });
    },
  );

  app.get(
    "/v1/:municipalityId/usuarios/aces/:id/imoveis",
    requirePermission("visits:read"),
    async (request, response) => {
      const aceId = String(request.params.id);
      const ace = await organizationDirectory!.findUserById(
        request.user!.municipalityId,
        aceId,
      );
      if (ace && (ace.funcao !== "CAMPO" || !userInScope(request, ace)))
        return response.status(404).json({ error: "ACE não encontrado" });
      if (!ace)
        return response.status(404).json({ error: "ACE não encontrado" });
      if (request.user?.role === "AGENTE_CAMPO" && aceId !== request.user.id)
        return response.status(404).json({ error: "ACE não encontrado" });
      const assignedProperties = (
        await propertyQueries.list.execute({
          assignedAceId: aceId,
          municipalityId: request.user!.municipalityId,
        })
      ).filter(
        (property) =>
          property.municipalityId === request.user!.municipalityId &&
          resourceInScope(request, property),
      );
      const includeUnvisited =
        String(request.query.incluirNaoVisitados ?? "true") !== "false";
      const latestVisits = await latestVisitIndexByProperty(
        request.user!.municipalityId,
      );
      const properties = assignedProperties
        .map((property) => ({
          property,
          latestVisit: latestVisits.get(property.id) ?? null,
        }))
        .filter(({ latestVisit }) => includeUnvisited || latestVisit !== null);
      const visitsByCycle = await visitIndexByPropertyAndCycle(
        request.user!.municipalityId,
      );
      return response.json({
        data: properties.map(({ property, latestVisit }) => {
          return projectTerritoryProperty(property, {
            visitsByCycle: visitsByCycle.get(property.id) ?? {},
            semVisita: latestVisit === null,
            latestVisit: normalizeVisit(latestVisit),
            demoCoordinates: true,
          });
        }),
      });
    },
  );
}
