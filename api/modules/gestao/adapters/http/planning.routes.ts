import type { Express } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";
import type {
  CreateCycleInput,
  CreateCycleActionInput,
  UpdateCycleInput,
} from "../../application/planning-contracts";
import { municipalYear } from "../../../../core/domain/brazil-date-time";

export function registerRoutes(app: Express, context: ApiRouteServices) {
  const {
    planningOperations,
    organizationDirectory,
    territoryReader,
    planningCycleReader,
    userInScope,
    territoryInScope,
    cycleBelongsToMunicipality,
    requirePermission,
    validateBody,
    cycleActionBodySchema,
    cycleBodySchema,
  } = context;

  app.get(
    "/v1/:municipalityId/ciclos",
    requirePermission("planning:read"),
    async (request, response) =>
      response.json({
        data: await planningCycleReader!.listCycles(
          request.user!.municipalityId,
        ),
      }),
  );

  app.get(
    "/v1/:municipalityId/planejamento/ciclos",
    requirePermission("planning:read"),
    async (request, response) => {
      const cycleReader = planningCycleReader as typeof planningCycleReader & {
        resolveYearForMunicipality?: (
          municipalityId: string,
        ) => Promise<number>;
      };
      const requestedYear =
        request.query.ano !== undefined
          ? Number(request.query.ano)
          : cycleReader?.resolveYearForMunicipality
            ? await cycleReader.resolveYearForMunicipality(
                request.user!.municipalityId,
              )
            : municipalYear();
      if (
        !Number.isInteger(requestedYear) ||
        requestedYear < 2000 ||
        requestedYear > 2100
      ) {
        return response.status(400).json({
          error: { code: "INVALID_YEAR", message: "Informe um ano válido." },
        });
      }

      const municipalityId = request.user!.municipalityId;
      const cycles = await planningCycleReader!.ensureCyclesForYear(
        municipalityId,
        requestedYear,
      );
      return response.json({ data: cycles });
    },
  );

  app.get(
    "/v1/:municipalityId/planejamento/ciclos/:id/acoes",
    requirePermission("planning:read"),
    async (request, response) => {
      const cycleId = String(request.params.id);
      if (
        !(await cycleBelongsToMunicipality(
          cycleId,
          request.user!.municipalityId,
        ))
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      return response.json({
        data: await planningOperations.cycleActions(
          cycleId,
          request.user!.municipalityId,
        ),
        cicloId: cycleId,
        municipalityId: request.user!.municipalityId,
      });
    },
  );

  app.post(
    "/v1/:municipalityId/planejamento/ciclos",
    requirePermission("planning:manage"),
    validateBody(cycleBodySchema, "Ciclo inválido."),
    async (request, response) => {
      const input = request.body as CreateCycleInput;
      if (input.fim < input.inicio)
        return response.status(400).json({
          error: {
            code: "INVALID_DATE_RANGE",
            message: "O fim deve ser posterior ao início.",
          },
        });
      const cycle = await planningOperations.createCycle(
        input,
        request.user!.municipalityId,
        request.user!.id,
      );
      return response.status(201).json({ data: cycle });
    },
  );

  app.patch(
    "/v1/:municipalityId/planejamento/ciclos/:id",
    requirePermission("planning:manage"),
    validateBody(cycleBodySchema.partial(), "Atualização de ciclo inválida."),
    async (request, response) => {
      const cycle = await planningOperations.updateCycle(
        String(request.params.id),
        request.body as UpdateCycleInput,
        request.user!.municipalityId,
      );
      if (!cycle)
        return response
          .status(404)
          .json({ error: "Ciclo não encontrado ou encerrado." });
      return response.json({ data: cycle });
    },
  );

  app.post(
    "/v1/:municipalityId/planejamento/ciclos/:id/publicar",
    requirePermission("planning:manage"),
    async (request, response) => {
      const cycle = await planningOperations.publishCycle(
        String(request.params.id),
        request.user!.municipalityId,
      );
      if (!cycle)
        return response
          .status(404)
          .json({ error: "Ciclo não encontrado ou encerrado." });
      return response.json({ data: cycle });
    },
  );

  app.post(
    "/v1/:municipalityId/planejamento/ciclos/:id/acoes",
    requirePermission("planning:manage"),
    validateBody(cycleActionBodySchema, "Ação de ciclo inválida."),
    async (request, response) => {
      const cycleId = String(request.params.id);
      const municipalityId = request.user!.municipalityId;
      if (!(await cycleBelongsToMunicipality(cycleId, municipalityId)))
        return response.status(404).json({ error: "Ciclo não encontrado." });
      const input = request.body as CreateCycleActionInput;
      const territoryId = input.territorioId ?? input.bairroId;
      const [territories, users] = await Promise.all([
        territoryReader!.listTerritories(municipalityId),
        organizationDirectory!.listUsers(municipalityId),
      ]);
      const territory = territoryId
        ? territories.find((item) => item.id === territoryId)
        : undefined;
      const ace = input.aceId
        ? users.find(
            (item) =>
              item.id === input.aceId &&
              item.funcao === "CAMPO" &&
              userInScope(request, item),
          )
        : undefined;
      if (
        (territoryId &&
          (!territory || !territoryInScope(request, territory))) ||
        (input.aceId && !ace)
      )
        return response
          .status(404)
          .json({ error: "Território ou ACE não encontrado." });
      const action = await planningOperations.addCycleAction(
        cycleId,
        input,
        municipalityId,
        request.user!.id,
      );
      return response.status(201).json({ data: action });
    },
  );
}
