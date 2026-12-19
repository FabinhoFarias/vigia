import type { Express } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";

export function registerLocationEventsRoutes(
  app: Express,
  context: ApiRouteServices,
) {
  const {
    planningCycleReader,
    organizationDirectory,
    territoryReader,
    userInScope,
    municipalityName,
    requirePermission,
  } = context;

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
    async (request, response) => {
      const municipalityId = request.user!.municipalityId;
      const requestedCycleId =
        typeof request.query.cicloId === "string"
          ? request.query.cicloId
          : undefined;
      const cycles = requestedCycleId
        ? await planningCycleReader!.listCycles(municipalityId)
        : [];
      const cycle = requestedCycleId
        ? cycles.find((item) => item.id === requestedCycleId)
        : undefined;
      if (requestedCycleId && !cycle)
        return response.status(404).json({ error: "Ciclo não encontrado" });
      const users = await organizationDirectory!.listUsers(municipalityId);
      const allowedAceIds = new Set(
        users
          .filter(
            (user) => userInScope(request, user) && user.funcao === "CAMPO",
          )
          .map((user) => user.id),
      );
      const [eventsForMunicipality, mapBounds] = await Promise.all([
        territoryReader!.listLocationEvents(municipalityId, {
          agentIds: [...allowedAceIds],
        }),
        territoryReader!.mapBounds(municipalityId),
      ]);
      const events = eventsForMunicipality.filter(
        (event) =>
          !cycle ||
          event.cycleId === cycle.id ||
          (!event.cycleId &&
            event.timestamp.slice(0, 10) >= cycle.inicio &&
            event.timestamp.slice(0, 10) <= cycle.fim),
      );
      return response.json({
        data: {
          municipalityId,
          events,
          mapBounds,
          origem: "MOCK_API",
        },
      });
    },
  );

  app.get(
    "/v1/:municipalityId/mapas/aces",
    requirePermission("maps:read"),
    async (request, response) => {
      const users = await organizationDirectory!.listUsers(
        request.user!.municipalityId,
      );
      response.json({
        data: users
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
      });
    },
  );
}
