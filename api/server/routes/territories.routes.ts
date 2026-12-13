import { z } from "zod";
import type { Express, Request, Response } from "express";
import type { ApiRouteContext } from "./route-context";

export function registerRoutes(app: Express, context: ApiRouteContext) {
  const {
    municipalCatalog,
    aceOperations,
    propertyQueries,
    catalogData,
    resourceInScope,
    userInScope,
    operationalSnapshot,
    getScopedProperties,
    scopedTerritories,
    normalizeVisit,
    municipalityName,
    defaultCycleId,
    visitIndexByPropertyAndCycle,
    latestVisitIndexByProperty,
    cycleBelongsToMunicipality,
    z,
    requirePermission,
    validateBody,
    assignmentBodySchema,
  } = context;

  app.get(
    "/v1/:municipalityId/territorios",
    requirePermission("territory:read"),
    async (request, response) =>
      response.json({
        data: (await scopedTerritories(request)).map((territory) => ({
          ...territory,
          name: territory.nome,
          city: municipalityName(request.user!.municipalityId),
          district: territory.zona === "Rural" ? "Área Rural" : "Área Urbana",
          density: territory.population ? territory.population : 0,
        })),
      }),
  );

  app.get(
    "/v1/:municipalityId/quarteiroes",
    requirePermission("territory:read"),
    async (request, response) => {
      const municipalityId = request.user!.municipalityId;
      const [properties, territories] = await Promise.all([
        getScopedProperties(request),
        scopedTerritories(request),
      ]);
      const cicloId = request.query.cicloId
        ? String(request.query.cicloId)
        : undefined;
      if (cicloId && !cycleBelongsToMunicipality(cicloId, municipalityId))
        return response.status(404).json({ error: "Ciclo não encontrado" });
      const snapshot = await operationalSnapshot(
        municipalityId,
        cicloId,
        request,
      );
      const blocks = [...new Set(properties.map((property) => property.block))]
        .sort((left, right) => left - right)
        .map((numero) => {
          const assignment = aceOperations
            .assignments(undefined, municipalityId)
            .find(
              (item) =>
                String(item.quarteiraoId).endsWith(`-${numero}`) &&
                (request.user?.role !== "AGENTE_CAMPO" ||
                  item.aceId === request.user.id),
            );
          const property = properties.find((item) => item.block === numero);
          const territory = territories.find(
            (item) => item.nome === property?.neighborhood,
          );
          const assignedProperties = properties.filter(
            (item) =>
              item.block === numero && item.assignedAceId === assignment?.aceId,
          );
          const visited = assignedProperties.filter((item) =>
            snapshot.visitedPropertyIds.has(item.id),
          ).length;
          return {
            id:
              assignment?.quarteiraoId ??
              (municipalityId === "lagoa-de-itaenga"
                ? `quarteirao-${numero}`
                : `${municipalityId}-quarteirao-${numero}`),
            numero,
            bairro: territory?.nome ?? property?.neighborhood ?? "",
            aceId: assignment?.aceId ?? null,
            cicloId: assignment?.cicloId ?? null,
            municipalityId,
            secretariaId: property?.secretariaId ?? null,
            unidadeId: property?.unidadeId ?? null,
            imoveisTotal: assignedProperties.length,
            visitados: visited,
            pendentes: Math.max(0, assignedProperties.length - visited),
            cobertura: assignedProperties.length
              ? Math.round((visited / assignedProperties.length) * 100)
              : 0,
          };
        });
      return response.json({ data: blocks });
    },
  );

  app.get(
    "/v1/:municipalityId/atribuicoes",
    requirePermission("territory:read"),
    (request, response) =>
      response.json({
        data: aceOperations
          .assignments(
            request.query.aceId ? String(request.query.aceId) : undefined,
            request.user!.municipalityId,
          )
          .filter((assignment) => {
            const block = Number(
              String(assignment.quarteiraoId).match(/(\d+)$/)?.[1],
            );
            const unitId = municipalCatalog.unitScopeForTerritory(
              request.user!.municipalityId,
              block > 30 ? "Rural" : "Urbana",
            );
            return Boolean(
              unitId &&
                (request.user?.role !== "AGENTE_CAMPO" ||
                  assignment.aceId === request.user.id) &&
                resourceInScope(request, {
                  secretariaId: municipalCatalog.secretaryForUnit(unitId),
                  unidadeId: unitId,
                }),
            );
          }),
      }),
  );

  app.post(
    "/v1/:municipalityId/atribuicoes",
    requirePermission("territory:manage"),
    validateBody(assignmentBodySchema, "Atribuição inválida."),
    async (request, response) => {
      const municipalityId = request.user!.municipalityId;
      const input = request.body as z.infer<typeof assignmentBodySchema>;
      const blockMatch = input.quarteiraoId.match(
        /^(?:(.+)-)?quarteirao-(\d+)$/,
      );
      const blockNumber = Number(blockMatch?.[2]);
      const scopedBlockId =
        municipalityId === "lagoa-de-itaenga"
          ? `quarteirao-${blockNumber}`
          : `${municipalityId}-quarteirao-${blockNumber}`;
      const scopedProperties = (
        await propertyQueries.list.execute({ municipalityId })
      ).filter((property) => resourceInScope(request, property));
      const blockExists = scopedProperties.some(
        (property) => property.block === blockNumber,
      );
      if (
        !blockMatch ||
        !Number.isInteger(blockNumber) ||
        blockNumber < 1 ||
        !blockExists ||
        (input.quarteiraoId !== scopedBlockId &&
          !aceOperations
            .assignments(undefined, municipalityId)
            .some((item) => item.quarteiraoId === input.quarteiraoId)) ||
        !cycleBelongsToMunicipality(input.cicloId, municipalityId)
      )
        return response
          .status(404)
          .json({ error: "Território ou ciclo não encontrado" });
      if (
        input.aceId !== null &&
        !catalogData.usuarios.some(
          (user) =>
            user.id === input.aceId &&
            user.funcao === "CAMPO" &&
            userInScope(request, user) &&
            user.unidadeIds?.includes(
              municipalCatalog.unitScopeForTerritory(
                municipalityId,
                blockNumber > 30 ? "Rural" : "Urbana",
              ) ?? "",
            ),
        )
      )
        return response.status(404).json({ error: "ACE não encontrado" });
      return response.status(201).json({
        data: await aceOperations.upsertAssignment(input, municipalityId),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/cobertura",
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
      const snapshot = await operationalSnapshot(
        request.user!.municipalityId,
        cicloId,
        request,
      );
      const atribuidos = snapshot.assignedProperties.length;
      const visitados = snapshot.assignedProperties.filter((property) =>
        snapshot.visitedPropertyIds.has(property.id),
      ).length;
      const visitadosMunicipais = snapshot.properties.filter((property) =>
        snapshot.visitedPropertyIds.has(property.id),
      ).length;
      const pendentesMunicipais = Math.max(
        0,
        snapshot.properties.length - visitadosMunicipais,
      );
      const semAtribuicao = Math.max(
        0,
        snapshot.properties.length - atribuidos,
      );
      return response.json({
        data: {
          municipalityId: request.user!.municipalityId,
          cicloId: cicloId ?? defaultCycleId(request.user!.municipalityId),
          atribuidos,
          visitados,
          pendentes: Math.max(0, atribuidos - visitados),
          percentual: atribuidos
            ? Math.round((visitados / atribuidos) * 100)
            : 0,
          totalImoveisMunicipais: snapshot.properties.length,
          visitadosMunicipais,
          pendentesMunicipais,
          semAtribuicao,
          percentualMunicipal: snapshot.properties.length
            ? Math.round(
                (visitadosMunicipais / snapshot.properties.length) * 100,
              )
            : 0,
        },
      });
    },
  );

  app.get(
    "/v1/:municipalityId/cobertura/aces",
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
      const snapshot = await operationalSnapshot(
        request.user!.municipalityId,
        cicloId,
        request,
      );
      return response.json({
        data: catalogData.usuarios
          .filter((user) => userInScope(request, user))
          .map((user) => {
            const assigned = snapshot.assignedProperties.filter(
              (property) => property.assignedAceId === user.id,
            );
            const visited = new Set(
              snapshot.visits
                .filter((visit) => visit.aceId === user.id)
                .map((visit) => String(visit.imovelId)),
            ).size;
            return {
              ...user,
              atribuidos: assigned.length,
              visitados: visited,
              pendentes: Math.max(0, assigned.length - visited),
              cobertura: assigned.length
                ? Math.round((visited / assigned.length) * 100)
                : 0,
            };
          }),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/cobertura/territorios",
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
      const snapshot = await operationalSnapshot(
        request.user!.municipalityId,
        cicloId,
        request,
      );
      return response.json({
        data: (await scopedTerritories(request)).map((territory) => {
          const territoryProperties = snapshot.assignedProperties.filter(
            (property) => property.neighborhood === territory.nome,
          );
          const visited = territoryProperties.filter((property) =>
            snapshot.visitedPropertyIds.has(property.id),
          ).length;
          return {
            ...territory,
            atribuidos: territoryProperties.length,
            visitados: visited,
            pendentes: territoryProperties.length - visited,
            cobertura: territoryProperties.length
              ? Math.round((visited / territoryProperties.length) * 100)
              : 0,
          };
        }),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/mapas",
    requirePermission("maps:read"),
    (request, response) =>
      response.json({
        data: {
          municipalityId: request.user!.municipalityId,
          municipio: municipalityName(request.user!.municipalityId),
          origem: "MOCK",
        },
      }),
  );

  app.get(
    "/v1/:municipalityId/hotspots",
    requirePermission("maps:read"),
    (request, response) => {
      const municipalityId = request.user!.municipalityId;
      const allowedAceIds = new Set(
        catalogData.usuarios
          .filter(
            (user) => userInScope(request, user) && user.funcao === "CAMPO",
          )
          .map((user) => user.id),
      );
      const events = municipalCatalog
        .locationEvents()
        .filter(
          (event) =>
            event.municipalityId === municipalityId &&
            allowedAceIds.has(event.agentId),
        );
      return response.json({
        data: {
          municipalityId,
          events,
          mapBounds: municipalCatalog.mapBounds(municipalityId),
          origem: "MOCK_API",
        },
      });
    },
  );

  app.get(
    "/v1/:municipalityId/ingestao",
    requirePermission("territory:manage"),
    async (request, response) =>
      response.json({
        data: {
          municipalityId: request.user!.municipalityId,
          municipalityName: municipalityName(request.user!.municipalityId),
          sources: ["e-SUS PEC", "SINAN", "SIM"],
          territories: (await scopedTerritories(request)).map((territory) => ({
            id: territory.id,
            name: territory.nome,
          })),
          status: "PRONTO",
          origem: "MOCK_API",
        },
      }),
  );

  app.get(
    "/v1/:municipalityId/priorizacao",
    requirePermission("prioritization:read"),
    async (request, response) => {
      const municipalityId = request.user!.municipalityId;
      const territories = await scopedTerritories(request);
      const properties = await getScopedProperties(request);
      const snapshot = await operationalSnapshot(
        municipalityId,
        undefined,
        request,
      );
      const data = territories.map((territory) => {
        const territoryProperties = properties.filter(
          (property) => property.neighborhood === territory.nome,
        );
        const territoryVisits = snapshot.visits.filter((visit) =>
          territoryProperties.some(
            (property) => property.id === String(visit.imovelId ?? ""),
          ),
        );
        return {
          id: territory.id,
          municipalityId,
          nome: territory.nome,
          distrito: territory.zona === "Rural" ? "Área Rural" : "Área Urbana",
          notificacoesRecentes: Number(territory.suspectedCases ?? 0),
          notificacoesAnteriores: Math.max(
            0,
            Number(territory.suspectedCases ?? 0) - 6,
          ),
          focosInformados: Number(territory.vectorFoci ?? 0),
          imoveisPendentes: Math.max(
            0,
            territoryProperties.length - territoryVisits.length,
          ),
          imoveisTotal: territoryProperties.length,
          origem: "MOCK_API",
        };
      });
      return response.json({ data, municipalityId });
    },
  );

  app.get(
    "/v1/:municipalityId/diagnostico",
    requirePermission("diagnosis:read"),
    async (request, response) => {
      const municipalityId = request.user!.municipalityId;
      const territories = await scopedTerritories(request);
      const data = territories.map((territory) => ({
        id: territory.id,
        name: territory.nome,
        district: territory.zona === "Rural" ? "Área Rural" : "Área Urbana",
        city: municipalityName(municipalityId),
        population: Number(territory.population ?? 0),
        suspectedCases: Number(territory.suspectedCases ?? 0),
        ratePer100k: Number(territory.ratePer100k ?? 0),
        risk: territory.risk,
        density: Number(territory.population ?? 0),
        vectorFoci: Number(territory.vectorFoci ?? 0),
        apsVisits: Number(territory.apsVisits ?? 0),
        apsCases: Number(territory.apsCases ?? 0),
        trigger: Boolean(territory.trigger),
      }));
      return response.json({
        data: {
          municipalityId,
          municipality: {
            name: municipalityName(municipalityId),
            state: "PE",
          },
          territories: data,
          weeklySeries: {
            labels: territories.length
              ? [
                  "SE 31",
                  "SE 32",
                  "SE 33",
                  "SE 34",
                  "SE 35",
                  "SE 36",
                  "SE 37",
                  "SE 38",
                  "SE 39",
                  "SE 40",
                  "SE 41",
                  "SE 42",
                ]
              : [],
            aps: territories.length
              ? [27, 29, 34, 31, 40, 47, 61, 70, 76, 89, 92, 104]
              : [],
            sinan: territories.length
              ? [18, 20, 21, 24, 25, 30, 36, 43, 48, 57, 63, 72]
              : [],
          },
          metrics: {
            antecedenciaMediaDias: territories.length ? 18 : 0,
            atendimentosFebris7Dias: territories.length ? 38 : 0,
            notificacoesPendentes: territories.length ? 6 : 0,
          },
          origem: "MOCK_API",
        },
        municipalityId,
      });
    },
  );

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
      const visitsByCycle = visitIndexByPropertyAndCycle(
        request.user!.municipalityId,
      );
      const latestVisits = latestVisitIndexByProperty(
        request.user!.municipalityId,
      );
      response.setHeader("X-Total-Count", String(result.length));
      response.setHeader("X-Page", String(page));
      response.setHeader("X-Page-Size", String(limit));
      return response.json({
        data: pageItems.map((property) => {
          return {
            ...property,
            numero: property.number,
            tipo: property.type,
            logradouro: property.street,
            quarteirao: String(property.block),
            codigoLocal: property.id,
            imovelVersaoId: property.id,
            territorioId: property.neighborhood,
            territorioVersaoId: "mock-v1",
            situacaoCadastral: "ATIVO",
            zona:
              catalogData.territorios.find(
                (territory) =>
                  territory.nome === property.neighborhood &&
                  territory.municipalityId === request.user!.municipalityId,
              )?.zona === "Rural"
                ? "RURAL"
                : "URBANA",
            lado: "NORTE",
            sequenciaPercurso: Number(property.number),
            coordenadas: {
              latitude: property.latitude,
              longitude: property.longitude,
              origem: "CADASTRO",
            },
            pontoMapa: property.pontoMapa,
            visitasPorCiclo: visitsByCycle.get(property.id) ?? {},
            ultimaVisita: normalizeVisit(latestVisits.get(property.id) ?? null),
          };
        }),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/imoveis/:id",
    requirePermission("visits:read"),
    async (request, response) => {
      const property = await propertyQueries.get.execute(
        String(request.params.id),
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
      return response.json({
        data: {
          ...property,
          numero: property.number,
          tipo: property.type,
          logradouro: property.street,
          quarteirao: String(property.block),
          codigoLocal: property.id,
          imovelVersaoId: property.id,
          territorioId: property.neighborhood,
          territorioVersaoId: "mock-v1",
          situacaoCadastral: "ATIVO",
          zona: "URBANA",
          lado: "NORTE",
          sequenciaPercurso: Number(property.number),
          coordenadas: {
            latitude: property.latitude,
            longitude: property.longitude,
            origem: "CADASTRO",
          },
          pontoMapa: property.pontoMapa,
          visitasPorCiclo:
            visitIndexByPropertyAndCycle(request.user!.municipalityId).get(
              property.id,
            ) ?? {},
          ultimaVisita: normalizeVisit(
            aceOperations.latestVisit(
              property.id,
              request.user!.municipalityId,
            ),
          ),
        },
      });
    },
  );

  app.get(
    "/v1/:municipalityId/usuarios/aces/:id/imoveis",
    requirePermission("visits:read"),
    async (request, response) => {
      const aceId = String(request.params.id);
      const ace = catalogData.usuarios.find(
        (user) =>
          user.id === aceId &&
          user.funcao === "CAMPO" &&
          userInScope(request, user),
      );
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
      const latestVisits = latestVisitIndexByProperty(
        request.user!.municipalityId,
      );
      const properties = assignedProperties
        .map((property) => ({
          property,
          latestVisit: latestVisits.get(property.id) ?? null,
        }))
        .filter(({ latestVisit }) => includeUnvisited || latestVisit !== null);
      const visitsByCycle = visitIndexByPropertyAndCycle(
        request.user!.municipalityId,
      );
      return response.json({
        data: properties.map(({ property, latestVisit }) => {
          return {
            ...property,
            numero: property.number,
            tipo: property.type,
            logradouro: property.street,
            quarteirao: String(property.block),
            codigoLocal: property.id,
            imovelVersaoId: property.id,
            territorioId: property.neighborhood,
            situacaoCadastral: "ATIVO",
            zona: "URBANA",
            lado: "NORTE",
            sequenciaPercurso: Number(property.number),
            coordenadas: {
              latitude: -7.94,
              longitude: -35.29,
              origem: "CADASTRO_DEMO",
            },
            pontoMapa: { x: 0, y: 0 },
            visitasPorCiclo: visitsByCycle.get(property.id) ?? {},
            semVisita: latestVisit === null,
            ultimaVisita: normalizeVisit(latestVisit),
          };
        }),
      });
    },
  );

  app.get(
    "/v1/:municipalityId/mapas/aces",
    requirePermission("maps:read"),
    (request, response) =>
      response.json({
        data: catalogData.usuarios
          .filter((user) => userInScope(request, user))
          .map((user, index) => ({
            municipalityId: user.municipalityId,
            aceId: user.id,
            nome: user.nome,
            latitude: -7.94 + index * 0.002,
            longitude: -35.29 + index * 0.002,
            atualizadoEm: "2026-11-22T09:00:00-03:00",
            origem: "MOCK",
          })),
      }),
  );
}
