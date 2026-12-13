import crypto from "node:crypto";
import type { Request, Response } from "express";
import { z } from "zod";
import type { ApiUseCases } from "../../backend/application/ports/inbound/api-use-cases";
import {
  generateCycleOperationalReport,
  generateWeeklyOperationalReport,
} from "./application/periodic-reports";
import { auditIdentityEvent } from "../../core/adapters/http/request-audit";
import { loginClientKeyFromAddress } from "../../core/adapters/http/client-key";
import type { ApiRouteServices, RouteUtilities } from "../../http-contracts";

function isValidDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return (
    Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === value
  );
}

export function createApiRouteServices(
  dependencies: ApiUseCases,
  utilities: RouteUtilities,
): ApiRouteServices {
  const {
    properties: propertyQueries,
    identity,
    loginAttempts,
    operationalReports,
    resolveReportPeriod,
    municipalAccess,
    municipalCatalog,
    aceOperations,
    workflowOperations: compatibilityWorkflowOperations,
  } = dependencies;
  const workflowOperations = {
    ...compatibilityWorkflowOperations,
    ...dependencies.planningOperations,
    ...dependencies.laboratoryOperations,
    ...dependencies.inventoryOperations,
    ...dependencies.sanitationOperations,
  };
  const { crypto, z } = utilities;
  const catalogData = {
    get usuarios() {
      return municipalCatalog.users();
    },
    get territorios() {
      return municipalCatalog.territories();
    },
    get ciclos() {
      return municipalCatalog.cycles();
    },
    get amostras() {
      return municipalCatalog.samples();
    },
    get estoque() {
      return municipalCatalog.stock();
    },
  };
  const demoUserLogin = async (
    request: Request,
    response: Response,
    clientType: "WEB" | "MOBILE",
  ) => {
    const input = z
      .object({
        email: z.string().email(),
        password: z.string().min(8),
        role: z.string(),
      })
      .safeParse(request.body);
    const clientKey = loginClientKeyFromAddress(request.ip);
    if (!input.success) {
      await loginAttempts.recordFailure(clientKey);
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType,
        reason: "invalid_request",
        httpStatus: 400,
      });
      return response.status(400).json({ error: "Credenciais inválidas" });
    }
    let session;
    try {
      session = await identity.authenticateDemoUser({
        ...input.data,
        clientType,
      });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Provedor de identidade indisponível";
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType,
        reason: "provider_unavailable",
        httpStatus: 503,
      });
      return response.status(503).json({ error: message });
    }
    if (!session) {
      await loginAttempts.recordFailure(clientKey);
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType,
        reason: "invalid_credentials",
      });
      return response.status(401).json({ error: "Credenciais inválidas" });
    }
    await loginAttempts.clear(clientKey);
    auditIdentityEvent(request, "identity_login_succeeded", {
      outcome: "success",
      clientType,
      municipalityId: session.principal.municipalityId,
      actorId: session.principal.id,
    });
    if (clientType === "MOBILE") {
      response.setHeader("Cache-Control", "no-store");
      return response.json({
        access_token: session.accessToken,
        token_type: session.tokenType,
        expires_in: session.expiresIn,
        scope: session.principal.scopes.join(" "),
        municipality_id: session.principal.municipalityId,
      });
    }
    response.cookie("vigia_access_token", session.accessToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: session.expiresIn * 1000,
      path: "/",
    });
    response.setHeader("Cache-Control", "no-store");
    return response.json({
      data: { user: session.principal, expiresIn: session.expiresIn },
    });
  };
  function resourceInScope(
    request: Request,
    resource: {
      municipalityId?: string;
      secretariaId?: string;
      unidadeId?: string;
    },
  ) {
    return municipalAccess.allowsResource(request.user!, resource);
  }

  function userInScope(
    request: Request,
    target: {
      id: string;
      municipalityId: string;
      secretariaId?: string;
      unidadeIds?: string[];
    },
  ) {
    return municipalAccess.allowsUser(request.user!, target);
  }

  function territoryInScope(
    request: Request,
    territory: ReturnType<typeof municipalCatalog.territories>[number],
  ) {
    return resourceInScope(request, territory);
  }

  function synchronizationInScope(
    request: Request,
    record: Record<string, unknown> | null,
  ) {
    return municipalAccess.allowsSynchronization(request.user!, record);
  }

  async function operationalSnapshot(
    municipalityId: string,
    cicloId?: string,
    request?: Request,
  ) {
    const cicloAtivo = cicloId ?? defaultCycleId(municipalityId);
    const municipalityProperties = await propertyQueries.list.execute({
      municipalityId,
      ...(request?.user?.role === "AGENTE_CAMPO"
        ? { assignedAceId: request.user.id }
        : {}),
    });
    const properties = municipalityProperties.filter(
      (property) =>
        property.municipalityId === municipalityId &&
        (!request || resourceInScope(request, property)),
    );
    const assignedProperties = properties.filter(
      (property) => property.assignedAceId,
    );
    const propertyIds = new Set(properties.map((property) => property.id));
    const visits = aceOperations
      .visits({ municipalityId })
      .filter(
        (visit) =>
          propertyIds.has(String(visit.imovelId ?? "")) &&
          (request?.user?.role !== "AGENTE_CAMPO" ||
            visit.aceId === request.user.id) &&
          String(visit.cicloId ?? defaultCycleId(municipalityId)) ===
            cicloAtivo,
      );
    const visitedPropertyIds = new Set(
      visits.map((visit) => String(visit.imovelId ?? "")),
    );
    return {
      properties,
      assignedProperties,
      visits,
      visitedPropertyIds,
      cicloId: cicloAtivo,
    };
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

  async function scopedPropertyIds(request: Request) {
    const properties = await getScopedProperties(request);
    return new Set(
      properties
        .filter((property) => resourceInScope(request, property))
        .map((property) => property.id),
    );
  }

  async function getScopedProperties(request: Request) {
    const properties = await propertyQueries.list.execute({
      municipalityId: request.user!.municipalityId,
      ...(request.user?.role === "AGENTE_CAMPO"
        ? { assignedAceId: request.user.id }
        : {}),
    });
    return properties.filter(
      (property) =>
        property.municipalityId === request.user!.municipalityId &&
        resourceInScope(request, property),
    );
  }

  async function scopedTerritories(request: Request) {
    const territories = catalogData.territorios.filter(
      (territory) =>
        territory.municipalityId === request.user!.municipalityId &&
        territoryInScope(request, territory),
    );
    if (request.user?.role !== "AGENTE_CAMPO") return territories;
    const ownedNeighborhoods = new Set(
      (await getScopedProperties(request)).map(
        (property) => property.neighborhood,
      ),
    );
    return territories.filter((territory) =>
      ownedNeighborhoods.has(territory.nome),
    );
  }

  function normalizeVisit(visit: Record<string, unknown> | null) {
    if (!visit) return null;
    const createdAt = String(visit.createdAt ?? new Date().toISOString());
    return {
      ...visit,
      dataAtividade: String(visit.dataAtividade ?? createdAt.slice(0, 10)),
      formulario: (visit.formulario ?? {}) as Record<string, unknown>,
      operacaoSync: visit.operacaoSync ?? {
        operationUuid: String(visit.id),
        status: visit.status === "SINCRONIZADO" ? "RECEBIDA" : "PENDENTE",
        recebidaEm: visit.status === "SINCRONIZADO" ? createdAt : null,
      },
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

  function latestVisitIndexByProperty(municipalityId: string) {
    const latestVisits = new Map<string, Record<string, unknown>>();
    for (const visit of aceOperations.visits({ municipalityId })) {
      const propertyId = String(visit.imovelId ?? "");
      if (!propertyId) continue;
      const current = latestVisits.get(propertyId);
      const currentDate = String(visit.dataAtividade ?? visit.createdAt ?? "");
      const previousDate = String(
        current?.dataAtividade ?? current?.createdAt ?? "",
      );
      if (!current || currentDate >= previousDate)
        latestVisits.set(propertyId, visit);
    }
    return latestVisits;
  }

  function visitIndexByPropertyAndCycle(municipalityId: string) {
    const availableCycles = catalogData.ciclos.filter(
      (cycle) => cycle.municipalityId === municipalityId,
    );
    type CycleVisitSummary = {
      id: string;
      acesso: "REALIZADO" | "FECHADO" | "RECUSA";
      dataAtividade: string;
      formulario: { depositos: Record<string, number> };
    };
    const index = new Map<string, Record<string, CycleVisitSummary | null>>();
    for (const visit of aceOperations.visits({ municipalityId })) {
      const propertyId = String(visit.imovelId ?? "");
      const cycleKey = cycleKeyForId(String(visit.cicloId ?? ""));
      if (!propertyId || !cycleKey) continue;

      const visitsForProperty = index.get(propertyId) ?? {};
      const previous = visitsForProperty[cycleKey];
      const currentDate = String(visit.dataAtividade ?? visit.createdAt ?? "");
      const previousDate = String(previous?.dataAtividade ?? "");
      if (!previous || currentDate >= previousDate) {
        const form = (visit.formulario ?? {}) as Record<string, unknown>;
        const deposits = (form.depositos ?? {}) as Record<string, number>;
        visitsForProperty[cycleKey] = {
          id: String(visit.id),
          acesso: visit.acesso as CycleVisitSummary["acesso"],
          dataAtividade: String(visit.dataAtividade ?? visit.createdAt ?? ""),
          formulario: { depositos: deposits },
        };
        index.set(propertyId, visitsForProperty);
      }
    }

    // A presença explícita de null diferencia "sem visita neste ciclo" de
    // "histórico não carregado" no contrato consumido pela tela.
    for (const [propertyId, visitsForProperty] of index) {
      for (const cycle of availableCycles) {
        const key = cycleKeyForId(cycle.id);
        if (key && !(key in visitsForProperty)) visitsForProperty[key] = null;
      }
      index.set(propertyId, visitsForProperty);
    }
    return index;
  }

  function cycleBelongsToMunicipality(cycleId: string, municipalityId: string) {
    return catalogData.ciclos.some(
      (cycle) =>
        cycle.id === cycleId && cycle.municipalityId === municipalityId,
    );
  }

  async function propertyBelongsToRequest(
    propertyId: unknown,
    request: Request,
  ) {
    if (typeof propertyId !== "string" || !propertyId) return null;
    const property = await propertyQueries.get.execute(
      propertyId,
      request.user!.municipalityId,
    );
    if (!property || property.municipalityId !== request.user!.municipalityId)
      return null;
    if (!resourceInScope(request, property)) return null;
    if (
      request.user?.role === "AGENTE_CAMPO" &&
      property.assignedAceId !== request.user.id
    )
      return null;
    return property;
  }

  async function visitBelongsToRequest(visitId: string, request: Request) {
    const visit = aceOperations.visit(visitId, request.user!.municipalityId);
    if (
      !visit ||
      (request.user?.role === "AGENTE_CAMPO" && visit.aceId !== request.user.id)
    )
      return null;
    const property = await propertyQueries.get.execute(
      String(visit.imovelId ?? ""),
      request.user!.municipalityId,
    );
    if (!property || !resourceInScope(request, property)) return null;
    return visit;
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
        error: { code: "INVALID_REPORT_PERIOD", message: "Data inicial posterior à data final." },
      });
    const assignedProperties = aceId
      ? snapshot.assignedProperties.filter((property) => property.assignedAceId === aceId)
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
      ? snapshot.assignedProperties.filter((property) => property.assignedAceId === aceId)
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
    ...dependencies,
    ...utilities,
    propertyQueries,
    catalogData,
    isValidDateOnly,
    resourceInScope,
    userInScope,
    territoryInScope,
    synchronizationInScope,
    operationalSnapshot,
    operationalReportSnapshot,
    scopedPropertyIds,
    getScopedProperties,
    scopedTerritories,
    normalizeVisit,
    municipalityName,
    defaultCycleId,
    cycleKeyForId,
    visitIndexByPropertyAndCycle,
    latestVisitIndexByProperty,
    cycleBelongsToMunicipality,
    propertyBelongsToRequest,
    visitBelongsToRequest,
    demoUserLogin,
    weeklyReportHandler,
    cycleReportHandler,
  };
}
