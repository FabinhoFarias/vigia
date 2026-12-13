import type { Request, Response } from "express";
import type { ApiRouteServices } from "../../../../http-contracts";
import {
  generateWeeklyOperationalReport,
  generateCycleOperationalReport,
} from "../../application/periodic-reports";

export function createReportRouteHelpers({
  catalogData,
  resourceInScope,
  userInScope,
  operationalReports,
  crypto,
}: Pick<
  ApiRouteServices,
  | "catalogData"
  | "resourceInScope"
  | "userInScope"
  | "operationalReports"
  | "crypto"
>) {
  function isValidDateOnly(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const timestamp = Date.parse(`${value}T00:00:00Z`);
    return (
      Number.isFinite(timestamp) &&
      new Date(timestamp).toISOString().slice(0, 10) === value
    );
  }
  async function operationalReportSnapshot(
    municipalityId: string,
    cycleId: string | undefined,
    request: Request,
  ) {
    const snapshot = await operationalReports.execute(municipalityId, cycleId);
    const properties = snapshot.properties.filter(
      (property) =>
        property.municipalityId === municipalityId &&
        resourceInScope(request, property) &&
        (request.user?.role !== "AGENTE_CAMPO" ||
          property.assignedAceId === request.user.id),
    );
    const propertyIds = new Set(properties.map((property) => property.id));
    const visits = snapshot.visits.filter(
      (visit) =>
        propertyIds.has(visit.imovelId) &&
        (request.user?.role !== "AGENTE_CAMPO" ||
          visit.aceId === request.user.id),
    );
    return {
      properties,
      assignedProperties: properties.filter((property) =>
        Boolean(property.assignedAceId),
      ),
      visits,
      returns: snapshot.returns.filter(
        (item) =>
          propertyIds.has(String(item.imovelId ?? "")) &&
          (request.user?.role !== "AGENTE_CAMPO" ||
            item.aceId === request.user.id),
      ),
    };
  }

  function municipalityName(municipalityId: string) {
    const names: Record<string, string> = {
      "lagoa-de-itaenga": "Lagoa de Itaenga",
      recife: "Recife",
    };
    return names[municipalityId] ?? municipalityId;
  }

  function defaultCycleId(municipalityId: string) {
    return (
      catalogData.ciclos.find(
        (cycle) =>
          cycle.municipalityId === municipalityId && cycle.status === "ATIVO",
      )?.id ?? ""
    );
  }

  function cycleKeyForId(cycleId: string) {
    const cycle = catalogData.ciclos.find((item) => item.id === cycleId);
    if (!cycle) return undefined;
    const start = new Date(`${cycle.inicio}T12:00:00`);
    return `${start.getFullYear()}-${Math.floor(start.getMonth() / 2) + 1}`;
  }

  function cycleBelongsToMunicipality(cycleId: string, municipalityId: string) {
    return catalogData.ciclos.some(
      (cycle) =>
        cycle.id === cycleId && cycle.municipalityId === municipalityId,
    );
  }

  const weeklyReportHandler = async (request: Request, response: Response) => {
    const cicloId = request.query.cicloId
      ? String(request.query.cicloId)
      : defaultCycleId(request.user!.municipalityId);
    if (
      cicloId &&
      !cycleBelongsToMunicipality(cicloId, request.user!.municipalityId)
    )
      return response.status(404).json({ error: "Ciclo não encontrado" });
    const snapshot = await operationalReportSnapshot(
      request.user!.municipalityId,
      cicloId,
      request,
    );
    const requestedAceId = request.query.aceId
      ? String(request.query.aceId)
      : undefined;
    if (
      requestedAceId &&
      !catalogData.usuarios.some(
        (user) =>
          user.id === requestedAceId &&
          user.funcao === "CAMPO" &&
          userInScope(request, user),
      )
    )
      return response.status(404).json({ error: "ACE não encontrado." });
    const aceId =
      request.user?.role === "AGENTE_CAMPO" ? request.user.id : requestedAceId;
    const aceVisits = aceId
      ? snapshot.visits.filter((visit) => visit.aceId === aceId)
      : snapshot.visits;
    const requestedWeek = request.query.semana
      ? String(request.query.semana)
      : undefined;
    const startInput = request.query.dataInicio
      ? String(request.query.dataInicio)
      : undefined;
    const endInput = request.query.dataFim
      ? String(request.query.dataFim)
      : undefined;
    if (
      (requestedWeek &&
        !/^\d{4}-W(?:0[1-9]|[1-4]\d|5[0-3])$/.test(requestedWeek)) ||
      (startInput && !/^\d{4}-\d{2}-\d{2}$/.test(startInput)) ||
      (endInput && !/^\d{4}-\d{2}-\d{2}$/.test(endInput))
    )
      return response.status(400).json({
        error: {
          code: "INVALID_REPORT_PERIOD",
          message:
            "Informe semana ISO (AAAA-Wnn) ou intervalo de datas válido.",
        },
      });
    if ([startInput, endInput].some((date) => date && !isValidDateOnly(date)))
      return response.status(400).json({
        error: {
          code: "INVALID_REPORT_PERIOD",
          message: "O intervalo contém uma data inexistente.",
        },
      });
    if (startInput && endInput && startInput > endInput)
      return response.status(400).json({
        error: {
          code: "INVALID_REPORT_PERIOD",
          message: "Data inicial posterior à data final.",
        },
      });
    const assignedProperties = aceId
      ? snapshot.assignedProperties.filter(
          (property) => property.assignedAceId === aceId,
        )
      : snapshot.assignedProperties;
    return response.json({
      data: generateWeeklyOperationalReport({
        municipalityId: request.user!.municipalityId,
        cycleId: cicloId,
        aceId,
        visits: aceVisits,
        assignedProperties,
        returns: snapshot.returns,
        week: requestedWeek,
        startDate: startInput,
        endDate: endInput,
        generatedAt: new Date().toISOString(),
        generationId: crypto.randomUUID(),
      }),
    });
  };
  const cycleReportHandler = async (request: Request, response: Response) => {
    const cicloId = request.query.cicloId
      ? String(request.query.cicloId)
      : undefined;
    if (
      cicloId &&
      !cycleBelongsToMunicipality(cicloId, request.user!.municipalityId)
    )
      return response.status(404).json({ error: "Ciclo não encontrado" });
    const reportCycleId =
      cicloId ?? defaultCycleId(request.user!.municipalityId);
    const snapshot = await operationalReportSnapshot(
      request.user!.municipalityId,
      reportCycleId,
      request,
    );
    const requestedAceId = request.query.aceId
      ? String(request.query.aceId)
      : undefined;
    if (
      requestedAceId &&
      !catalogData.usuarios.some(
        (user) =>
          user.id === requestedAceId &&
          user.funcao === "CAMPO" &&
          userInScope(request, user),
      )
    )
      return response.status(404).json({ error: "ACE não encontrado." });
    const aceId =
      request.user?.role === "AGENTE_CAMPO" ? request.user.id : requestedAceId;
    const visits = aceId
      ? snapshot.visits.filter((visit) => visit.aceId === aceId)
      : snapshot.visits;
    const assignedProperties = aceId
      ? snapshot.assignedProperties.filter(
          (property) => property.assignedAceId === aceId,
        )
      : snapshot.assignedProperties;
    return response.json({
      data: generateCycleOperationalReport({
        municipalityId: request.user!.municipalityId,
        cycleId: reportCycleId,
        aceId,
        visits,
        assignedProperties,
        returns: snapshot.returns,
        generatedAt: new Date().toISOString(),
        generationId: crypto.randomUUID(),
      }),
    });
  };
  return {
    isValidDateOnly,
    operationalReportSnapshot,
    municipalityName,
    defaultCycleId,
    cycleKeyForId,
    cycleBelongsToMunicipality,
    weeklyReportHandler,
    cycleReportHandler,
  };
}
