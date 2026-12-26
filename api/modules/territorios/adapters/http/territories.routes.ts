import type { Express } from "express";
import type { z } from "zod";
import type { ApiRouteServices } from "../../../../http-contracts";
import { cachedJson } from "../../../../core/adapters/http/scoped-read-response";

export function registerTerritoriesRoutes(
  app: Express,
  context: ApiRouteServices,
) {
  const {
    organizationDirectory,
    aceOperations,
    propertyQueries,
    resourceInScope,
    userInScope,
    operationalSnapshot,
    getScopedProperties,
    scopedTerritories,
    municipalityName,
    territoryBlocks,
    territoryCoverage,
    territoryPrioritization,
    cycleBelongsToMunicipality,
    normalizeCycleId,
    resolveCycleId,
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
      const cicloId = await resolveCycleId(
        normalizeCycleId(
          request.query.cicloId ? String(request.query.cicloId) : undefined,
        ),
        municipalityId,
      );
      if (
        cicloId &&
        !(await cycleBelongsToMunicipality(cicloId, municipalityId))
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      const snapshot = await operationalSnapshot(
        municipalityId,
        cicloId,
        request,
      );
      const blocks = territoryBlocks(request, {
        municipalityId,
        role: request.user?.role,
        userId: request.user?.id,
        properties,
        territories,
        assignments: await aceOperations.assignments(undefined, municipalityId),
        visits: snapshot.visits,
      });
      return response.json({ data: blocks });
    },
  );

  app.get(
    "/v1/:municipalityId/atribuicoes",
    requirePermission("territory:read"),
    async (request, response) => {
      const municipalityId = request.user!.municipalityId;
      const assignments = await aceOperations.assignments(
        request.query.aceId ? String(request.query.aceId) : undefined,
        municipalityId,
      );
      const scoped = await Promise.all(
        assignments.map(async (assignment) => {
          const block = Number(
            String(assignment.quarteiraoId).match(/(\d+)$/)?.[1],
          );
          const unitId = await organizationDirectory!.unitScopeForTerritory(
            municipalityId,
            block > 30 ? "Rural" : "Urbana",
          );
          const secretariaId = unitId
            ? await organizationDirectory!.secretaryForUnit(
                municipalityId,
                unitId,
              )
            : undefined;
          return unitId &&
            secretariaId &&
            (request.user?.role !== "AGENTE_CAMPO" ||
              assignment.aceId === request.user.id) &&
            resourceInScope(request, { secretariaId, unidadeId: unitId })
            ? assignment
            : null;
        }),
      );
      return response.json({ data: scoped.filter((item) => item !== null) });
    },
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
      const [users, unitId] = await Promise.all([
        organizationDirectory!.listUsers(municipalityId),
        organizationDirectory!.unitScopeForTerritory(
          municipalityId,
          blockNumber > 30 ? "Rural" : "Urbana",
        ),
      ]);
      if (
        !blockMatch ||
        !Number.isInteger(blockNumber) ||
        blockNumber < 1 ||
        !blockExists ||
        (input.quarteiraoId !== scopedBlockId &&
          !(await aceOperations.assignments(undefined, municipalityId)).some(
            (item) => item.quarteiraoId === input.quarteiraoId,
          )) ||
        !(await cycleBelongsToMunicipality(input.cicloId, municipalityId))
      )
        return response
          .status(404)
          .json({ error: "Território ou ciclo não encontrado" });
      if (
        input.aceId !== null &&
        !users.some(
          (user) =>
            user.id === input.aceId &&
            user.funcao === "CAMPO" &&
            userInScope(request, user) &&
            (request.user?.isPlatformAdmin === true ||
              user.unidadeIds?.includes(unitId ?? "")),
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
      const requestedCycleId = normalizeCycleId(
        request.query.cicloId ? String(request.query.cicloId) : undefined,
      );
      if (!requestedCycleId)
        return response.status(400).json({
          error: {
            code: "CYCLE_ID_REQUIRED",
            message: "Informe um ciclo cadastrado para consultar a cobertura.",
          },
        });
      const cicloId = await resolveCycleId(
        requestedCycleId,
        request.user!.municipalityId,
      );
      if (!cicloId)
        return response.status(404).json({ error: "Ciclo não encontrado" });
      if (
        !(await cycleBelongsToMunicipality(
          cicloId,
          request.user!.municipalityId,
        ))
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      return cachedJson({
        context,
        request,
        response,
        resource: "cobertura",
        cycleId: cicloId,
        load: async () => {
          const snapshot = await operationalSnapshot(
            request.user!.municipalityId,
            cicloId,
            request,
          );
          const users = await organizationDirectory!.listUsers(
            request.user!.municipalityId,
          );
          const coverage = territoryCoverage({
            municipalityId: request.user!.municipalityId,
            cycleId: cicloId,
            properties: snapshot.properties,
            assignedProperties: snapshot.assignedProperties,
            visitedPropertyIds: snapshot.visitedPropertyIds,
          });
          const aceIds = new Set(
            users
              .filter(
                (user) => user.funcao === "CAMPO" && userInScope(request, user),
              )
              .map((user) => user.id),
          );
          return {
            ...coverage,
            visitasRealizadas: snapshot.visits.filter(
              (visit) =>
                visit.acesso === "REALIZADO" &&
                aceIds.has(String(visit.aceId ?? "")),
            ).length,
          };
        },
      });
    },
  );

  app.get(
    "/v1/:municipalityId/cobertura/aces",
    requirePermission("reports:read"),
    async (request, response) => {
      const requestedCycleId = normalizeCycleId(
        request.query.cicloId ? String(request.query.cicloId) : undefined,
      );
      if (!requestedCycleId)
        return response.status(400).json({
          error: {
            code: "CYCLE_ID_REQUIRED",
            message: "Informe um ciclo cadastrado para consultar a cobertura.",
          },
        });
      const cicloId = await resolveCycleId(
        requestedCycleId,
        request.user!.municipalityId,
      );
      if (!cicloId)
        return response.status(404).json({ error: "Ciclo não encontrado" });
      if (
        !(await cycleBelongsToMunicipality(
          cicloId,
          request.user!.municipalityId,
        ))
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      return cachedJson({
        context,
        request,
        response,
        resource: "cobertura-aces",
        cycleId: cicloId!,
        load: async () => {
          const snapshot = await operationalSnapshot(
            request.user!.municipalityId,
            cicloId,
            request,
          );
          const users = await organizationDirectory!.listUsers(
            request.user!.municipalityId,
          );
          const aceRows = users
            .filter(
              (user) => user.funcao === "CAMPO" && userInScope(request, user),
            )
            .map((user) => {
              const assigned = snapshot.assignedProperties.filter(
                (property) => property.assignedAceId === user.id,
              );
              const coverage = territoryCoverage({
                municipalityId: request.user!.municipalityId,
                cycleId: snapshot.cicloId,
                properties: assigned,
                assignedProperties: assigned,
                visitedPropertyIds: new Set(
                  assigned
                    .map((property) => property.id)
                    .filter((propertyId) =>
                      snapshot.visitedPropertyIds.has(propertyId),
                    ),
                ),
              });
              return {
                ...user,
                atribuidos: coverage.atribuidos,
                visitados: coverage.visitados,
                pendentes: coverage.pendentes,
                cobertura: coverage.percentual,
                visitasRealizadas: snapshot.visits.filter(
                  (visit) =>
                    visit.aceId === user.id && visit.acesso === "REALIZADO",
                ).length,
              };
            });
          const histories = await Promise.all(
            aceRows.map(async (ace) => {
              const historyRequest = Object.create(request) as typeof request;
              Object.defineProperties(historyRequest, {
                params: { value: { ...request.params, id: ace.id } },
                query: {
                  value: { ...request.query, cicloId: snapshot.cicloId },
                },
              });
              const result = await context.aceHistory(historyRequest);
              const body = result.body as {
                data?: Record<string, unknown> & {
                  visitas?: unknown[];
                  retornos?: unknown[];
                };
              };
              const history = body.data ?? {};
              return [
                ace.id,
                {
                  ...history,
                  visitas: Array.isArray(history.visitas)
                    ? history.visitas.slice(-3).map((visit) => {
                        const row = visit as Record<string, unknown>;
                        return {
                          id: row.id,
                          dataAtividade: row.dataAtividade,
                          createdAt: row.createdAt,
                          acesso: row.acesso,
                          imovelId: row.imovelId,
                        };
                      })
                    : [],
                  retornosTotal: Array.isArray(history.retornos)
                    ? history.retornos.length
                    : 0,
                  retornos: undefined,
                },
              ] as const;
            }),
          );
          const historyByAce = new Map(histories);
          return aceRows.map((ace) => ({
            ...ace,
            historial: historyByAce.get(ace.id) ?? {},
          }));
        },
      });
    },
  );

  app.get(
    "/v1/:municipalityId/cobertura/territorios",
    requirePermission("reports:read"),
    async (request, response) => {
      const requestedCycleId = normalizeCycleId(
        request.query.cicloId ? String(request.query.cicloId) : undefined,
      );
      if (!requestedCycleId)
        return response.status(400).json({
          error: {
            code: "CYCLE_ID_REQUIRED",
            message: "Informe um ciclo cadastrado para consultar a cobertura.",
          },
        });
      const cicloId = await resolveCycleId(
        requestedCycleId,
        request.user!.municipalityId,
      );
      if (!cicloId)
        return response.status(404).json({ error: "Ciclo não encontrado" });
      if (
        !(await cycleBelongsToMunicipality(
          cicloId,
          request.user!.municipalityId,
        ))
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      return cachedJson({
        context,
        request,
        response,
        resource: "cobertura-territorios",
        cycleId: cicloId!,
        load: async () => {
          const snapshot = await operationalSnapshot(
            request.user!.municipalityId,
            cicloId,
            request,
          );
          const users = await organizationDirectory!.listUsers(
            request.user!.municipalityId,
          );
          return (await scopedTerritories(request)).map((territory) => {
            const territoryProperties = snapshot.assignedProperties.filter(
              (property) => property.neighborhood === territory.nome,
            );
            const allTerritoryPropertyIds = new Set(
              snapshot.properties
                .filter((property) => property.neighborhood === territory.nome)
                .map((property) => property.id),
            );
            const aceIds = new Set(
              users
                .filter(
                  (user) =>
                    user.funcao === "CAMPO" && userInScope(request, user),
                )
                .map((user) => user.id),
            );
            const coverage = territoryCoverage({
              municipalityId: request.user!.municipalityId,
              cycleId: snapshot.cicloId,
              properties: territoryProperties,
              assignedProperties: territoryProperties,
              visitedPropertyIds: snapshot.visitedPropertyIds,
            });
            return {
              ...territory,
              atribuidos: coverage.atribuidos,
              visitados: coverage.visitados,
              pendentes: coverage.pendentes,
              cobertura: coverage.percentual,
              visitasRealizadas: snapshot.visits.filter(
                (visit) =>
                  visit.acesso === "REALIZADO" &&
                  allTerritoryPropertyIds.has(String(visit.imovelId ?? "")) &&
                  aceIds.has(String(visit.aceId ?? "")),
              ).length,
            };
          });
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
      const data = territoryPrioritization({
        municipalityId,
        territories,
        properties,
        visits: snapshot.visits,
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
}
