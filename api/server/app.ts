import crypto from "node:crypto";
import express, { type Express, type Request, type Response } from "express";
import helmet from "helmet";
import cors from "cors";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import type { ApiUseCases } from "../backend/application/ports/inbound/api-use-cases";
import { summarizeVisitForms } from "../backend/domain/reporting/visit-form-summary";
import { authenticate, requirePermission } from "./security";
import { auditAuthenticatedRequest, auditIdentityEvent } from "./request-audit";
import { loginClientKeyFromAddress } from "./client-key";
import {
  assignmentBodySchema,
  attachmentBodySchema,
  cycleActionBodySchema,
  cycleBodySchema,
  manualFormBodySchema,
  occurrenceBodySchema,
  returnBodySchema,
  sampleAnalysisBodySchema,
  sampleReceiptBodySchema,
  sampleResultBodySchema,
  sanitationBodySchema,
  sanitationStatusBodySchema,
  synchronizationBodySchema,
  stockMovementBodySchema,
  visitBodySchema,
} from "./request-schemas";
import {
  apiErrorHandler,
  requestContext,
  validateBody,
} from "./request-context";

function isValidDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const timestamp = Date.parse(`${value}T00:00:00Z`);
  return (
    Number.isFinite(timestamp) &&
    new Date(timestamp).toISOString().slice(0, 10) === value
  );
}

export function createApi(dependencies: ApiUseCases): Express {
  const {
    properties: propertyQueries,
    identity,
    loginAttempts,
    operationalReports,
    resolveReportPeriod,
    municipalAccess,
    municipalCatalog,
    aceOperations,
    workflowOperations,
  } = dependencies;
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
  const app = express();
  const trustedProxyHops = Number(
    process.env.TRUST_PROXY_HOPS ?? (process.env.VERCEL ? 1 : 0),
  );
  app.set("trust proxy", trustedProxyHops > 0 ? trustedProxyHops : false);
  app.use(requestContext);

  const allowedOrigins = new Set(
    (process.env.API_ALLOWED_ORIGINS ?? "http://localhost:3000")
      .split(",")
      .map((origin) => origin.trim())
      .filter(Boolean),
  );
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.has(origin)) return callback(null, true);
        return callback(new Error("Origem não autorizada"));
      },
      credentials: true,
    }),
  );
  app.use(
    rateLimit({
      windowMs: 60_000,
      // Testes exercitam em sequência todas as rotas protegidas; mantém o
      // limite de produção sem interromper essa suíte de regressão.
      limit: process.env.NODE_ENV === "test" ? 10_000 : 120,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: (_request, response) =>
        response.status(429).json({
          error: {
            code: "RATE_LIMITED",
            message:
              "Muitas solicitações em pouco tempo. Aguarde um instante e tente novamente.",
          },
        }),
    }),
  );
  app.use((request, response, next) => {
    if (process.env.NODE_ENV === "production") {
      const protocol =
        request.header("x-forwarded-proto") ??
        (request.secure ? "https" : "http");
      if (protocol !== "https")
        return response.status(426).json({
          error: "Esta operação exige uma conexão segura HTTPS.",
        });
    }
    return next();
  });
  const loginRateLimit = (
    request: Request,
    response: Response,
    next: (error?: unknown) => void,
  ) => {
    if (process.env.NODE_ENV === "test") return next();
    const key = loginClientKeyFromAddress(request.ip);
    void Promise.resolve(loginAttempts.status(key))
      .then((result) => {
        if (!result.allowed) {
          auditIdentityEvent(request, "identity_rate_limited", {
            outcome: "limited",
            httpStatus: 429,
          });
          response.setHeader("Retry-After", String(result.retryAfterSeconds));
          response.status(429).json({
            error: "Muitas tentativas. Aguarde antes de tentar novamente.",
          });
          return;
        }
        next();
      })
      .catch(() => {
        response
          .status(503)
          .json({ error: "Proteção de autenticação indisponível" });
      });
  };
  app.use("/v1/auth/login", loginRateLimit);
  app.use("/v1/auth/mobile/login", loginRateLimit);
  app.use("/v1/auth/token", loginRateLimit);
  app.use(express.json({ limit: "1mb" }));
  app.use("/v1", (_request, response, next) => {
    response.setHeader("Cache-Control", "private, no-store, max-age=0");
    return next();
  });
  app.get("/health", (_request, response) => response.json({ status: "ok" }));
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
  app.post("/v1/auth/login", (request, response) =>
    demoUserLogin(request, response, "WEB"),
  );
  app.post("/v1/auth/mobile/login", (request, response) =>
    demoUserLogin(request, response, "MOBILE"),
  );
  app.post("/v1/auth/token", async (request, response) => {
    const input = z
      .object({
        grant_type: z.literal("client_credentials"),
        client_id: z.string().min(3).max(100),
        client_secret: z.string().min(1).max(256),
      })
      .safeParse(request.body);
    if (!input.success) {
      await loginAttempts.recordFailure(loginClientKeyFromAddress(request.ip));
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType: "INTEGRATION",
        reason: "invalid_request",
        httpStatus: 400,
      });
      return response
        .status(400)
        .json({ error: "Credenciais de integração inválidas" });
    }
    let session;
    try {
      session = await identity.authenticateIntegrationClient({
        clientId: input.data.client_id,
        clientSecret: input.data.client_secret,
      });
    } catch {
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType: "INTEGRATION",
        reason: "provider_unavailable",
        httpStatus: 503,
      });
      return response
        .status(503)
        .json({ error: "Provedor de identidade indisponível" });
    }
    if (!session) {
      await loginAttempts.recordFailure(loginClientKeyFromAddress(request.ip));
      auditIdentityEvent(request, "identity_login_failed", {
        outcome: "denied",
        clientType: "INTEGRATION",
        reason: "invalid_credentials",
      });
      return response
        .status(401)
        .json({ error: "Credenciais de integração inválidas" });
    }
    await loginAttempts.clear(loginClientKeyFromAddress(request.ip));
    auditIdentityEvent(request, "identity_token_issued", {
      outcome: "success",
      clientType: "INTEGRATION",
      clientId: session.principal.clientId,
      municipalityId: session.principal.municipalityId,
      actorId: session.principal.id,
    });
    response.setHeader("Cache-Control", "no-store");
    return response.json({
      access_token: session.accessToken,
      token_type: session.tokenType,
      expires_in: session.expiresIn,
      scope: session.principal.scopes.join(" "),
      municipality_id: session.principal.municipalityId,
    });
  });
  app.use("/v1", authenticate(identity.verifyAccessToken.bind(identity)));
  app.use("/v1", auditAuthenticatedRequest);
  app.post("/v1/auth/switch-role", async (request, response) => {
    const input = z
      .object({
        role: z.enum([
          "ADMIN",
          "GESTOR",
          "AGENTE_CAMPO",
          "LABORATORISTA",
          "DIGITADOR",
          "EPIDEMIOLOGISTA",
          "PROFISSIONAL_APS",
        ]),
      })
      .safeParse(request.body);
    if (!input.success) {
      return response.status(400).json({ error: "Perfil inválido" });
    }
    if (request.user?.clientType !== "WEB") {
      return response.status(403).json({
        error: "A troca de perfil demonstrativo está disponível apenas na web",
      });
    }
    const session = await identity.switchDemoUserRole(
      request.user,
      input.data.role,
    );
    if (!session) {
      return response.status(403).json({ error: "Perfil indisponível" });
    }
    if (request.accessToken) {
      await identity.revokeAccessToken(request.accessToken);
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
  });
  app.use("/v1/:municipalityId", (request, response, next) => {
    if (request.params.municipalityId !== request.user?.municipalityId) {
      return response.status(404).json({ error: "Rota não encontrada" });
    }
    return next();
  });
  app.get("/v1/:municipalityId/auth/me", (request, response) =>
    response.json({ data: request.user }),
  );

  app.post("/v1/:municipalityId/auth/logout", async (request, response) => {
    if (request.accessToken) {
      await identity.revokeAccessToken(request.accessToken);
    }
    response.clearCookie("vigia_access_token", { path: "/" });
    return response.status(204).send();
  });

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
          (!cicloId ||
            String(visit.cicloId ?? defaultCycleId(municipalityId)) ===
              cicloId),
      );
    const visitedPropertyIds = new Set(
      visits.map((visit) => String(visit.imovelId ?? "")),
    );
    return { properties, assignedProperties, visits, visitedPropertyIds };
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

  async function sampleDto(
    request: Request,
    sample: {
      id: string;
      municipalityId: string;
      imovelId: string;
      status: string;
      resultado: unknown;
      codigo?: string;
      observacaoResultado?: string;
      analistaId?: string;
      analisadaEm?: string;
      recebidaEm?: string | null;
      recebidaPor?: string | null;
      analiseIniciadaEm?: string | null;
    },
  ) {
    const property = (await getScopedProperties(request)).find(
      (item) => item.id === sample.imovelId,
    );
    if (!property) return null;

    const visit = aceOperations.latestVisit(
      property.id,
      request.user!.municipalityId,
    );
    const form = (visit?.formulario ?? {}) as Record<string, unknown>;
    const deposits = (form.depositos ?? {}) as Record<string, number>;
    const collector = catalogData.usuarios.find(
      (item) =>
        item.id === visit?.aceId &&
        item.municipalityId === request.user!.municipalityId,
    );
    const normalizedStatus =
      sample.status === "PENDENTE"
        ? "COLETADA"
        : sample.status === "ANALISADA"
          ? sample.resultado === "INCONCLUSIVO"
            ? "INCONCLUSIVA"
            : "CONCLUIDA"
          : sample.status;
    const rawResult = sample.resultado;
    const resultRecord =
      typeof rawResult === "object" && rawResult !== null
        ? (rawResult as Record<string, unknown>)
        : null;
    const result = resultRecord
      ? {
          species: String(resultRecord.species ?? "NAO_IDENTIFICADA"),
          phase: String(resultRecord.phase ?? "LARVA"),
          specimenCount: Number(resultRecord.specimenCount ?? 0),
          method: String(resultRecord.method ?? "Identificação morfológica"),
          conclusion: String(resultRecord.conclusion ?? "INCONCLUSIVO"),
          notes: String(resultRecord.notes ?? sample.observacaoResultado ?? ""),
          analyzedBy: String(sample.analistaId ?? ""),
          completedAt: String(sample.analisadaEm ?? ""),
        }
      : null;

    return {
      id: sample.id,
      municipalityId: sample.municipalityId,
      code: String(sample.codigo ?? sample.id),
      status: normalizedStatus,
      property: {
        id: property.id,
        localCode: property.id,
        street: property.street,
        number: property.number,
        block: String(property.block),
        sector: property.sector,
      },
      visitId: String(visit?.id ?? ""),
      collectedBy: collector?.nome ?? String(visit?.aceId ?? "ACE responsável"),
      collectedAt: String(
        visit?.dataAtividade ?? String(visit?.createdAt ?? "").slice(0, 10),
      ),
      tubeCount: Math.max(1, Number(form.quantidadeTubitos ?? 1)),
      sourceDeposit:
        Object.entries(deposits).find(
          ([, amount]) => Number(amount) > 0,
        )?.[0] ?? "A1",
      receivedAt: sample.recebidaEm ?? null,
      receivedBy: sample.recebidaPor ?? null,
      analysisStartedAt: sample.analiseIniciadaEm ?? null,
      result,
    };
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
  app.get(
    "/v1/:municipalityId/usuarios",
    requirePermission("users:read"),
    (request, response) =>
      response.json({
        data: catalogData.usuarios.filter((user) => userInScope(request, user)),
      }),
  );
  app.get(
    "/v1/:municipalityId/usuarios/aces",
    requirePermission("users:read"),
    (request, response) =>
      response.json({
        data: catalogData.usuarios.filter((user) => userInScope(request, user)),
      }),
  );
  app.get(
    "/v1/:municipalityId/usuarios/:id",
    requirePermission("users:read"),
    (request, response) => {
      const user = catalogData.usuarios.find(
        (item) =>
          item.id === String(request.params.id) && userInScope(request, item),
      );
      if (!user)
        return response.status(404).json({ error: "Usuário não encontrado" });
      return response.json({ data: user });
    },
  );
  app.get(
    "/v1/:municipalityId/permissoes",
    requirePermission("users:read"),
    (request, response) =>
      response.json({
        data: {
          municipalityId: request.user!.municipalityId,
          role: request.user?.role,
          permissions: "perfil",
        },
      }),
  );
  app.get(
    "/v1/:municipalityId/configuracao-municipal",
    requirePermission("territory:read"),
    (request, response) => {
      const municipalityId = request.user!.municipalityId;
      const organization = municipalCatalog
        .organizations()
        .find((item) => item.municipalityId === municipalityId);
      const territories = catalogData.territorios.filter(
        (item) => item.municipalityId === municipalityId,
      );
      const stock = catalogData.estoque.filter(
        (item) => item.municipalityId === municipalityId,
      );
      const moduleCatalog = [
        [
          "painel",
          "Visão geral",
          "/painel",
          "Indicadores operacionais municipais.",
        ],
        [
          "campo",
          "Operação de campo",
          "/visitas",
          "Imóveis, visitas, retornos e produção dos ACEs.",
        ],
        [
          "digitacao",
          "Digitação e relatórios",
          "/digitacao-relatorios",
          "Transcrição de fichas e consolidados.",
        ],
        [
          "mapas",
          "Mapas operacionais",
          "/mapas",
          "Camadas territoriais, imóveis e posições.",
        ],
        [
          "hotspots",
          "Hotspots",
          "/mapas",
          "Concentração espacial de eventos de campo.",
        ],
        [
          "laboratorio",
          "Laboratório",
          "/laboratorio",
          "Amostras, recebimento e resultados.",
        ],
        [
          "priorizacao",
          "Priorização territorial",
          "/priorizacao-territorial",
          "Critérios territoriais para revisão.",
        ],
        [
          "diagnostico",
          "Diagnóstico situacional",
          "/diagnostico",
          "Indicadores municipais agregados.",
        ],
        [
          "ingestao",
          "Ingestão de dados",
          "/ingestao",
          "Importação de arquivos autorizados.",
        ],
        [
          "simulacao",
          "Simulação e projeto piloto",
          "/simulacao",
          "Cenários de capacidade operacional.",
        ],
        [
          "usuarios",
          "Gestão de usuários",
          "/usuarios",
          "Perfis e vínculos de profissionais.",
        ],
      ].map(([id, label, route, description]) => ({
        id,
        label,
        route,
        description,
        enabled: true,
      }));
      const units = (organization?.unidades ?? []).map((unit) => ({
        id: unit.id,
        name: unit.id.includes("cadastro-imobiliario")
          ? "Cadastro Imobiliário"
          : unit.id.includes("rural")
            ? "Vigilância Ambiental Rural"
            : "Vigilância Ambiental Urbana",
        type: "VIGILANCIA",
        active: true,
        secretariaId: unit.secretariaId,
      }));
      const secretariats = (organization?.secretarias ?? []).map((unit) => ({
        id: unit.id,
        name: unit.nome,
      }));
      const ibgeCode =
        municipalityId === "lagoa-de-itaenga" ? "2608503" : "2611606";
      response.json({
        data: {
          municipalityId,
          municipio: municipalityName(municipalityId),
          ibgeCode,
          state: "PE",
          status: "ATIVO",
          secretariats,
          units,
          modules: moduleCatalog,
          branding: {
            shortName: municipalityName(municipalityId),
            primaryColor: municipalityId === "recife" ? "#0057b8" : "#006b4f",
            secondaryColor: municipalityId === "recife" ? "#facc15" : "#dbeafe",
            logoLabel: `Brasão da Prefeitura de ${municipalityName(municipalityId)}`,
          },
          parameters: {
            cycleDays: 60,
            strategicInspectionDays: 15,
            defaultZone: "Urbana",
            epidemiologicalWeekStart: "Domingo",
          },
          catalogs: [
            { name: "Tipos de imóvel", version: "2026.1", items: 10 },
            { name: "Depósitos Aedes", version: "2026.1", items: 7 },
            { name: "Atividades antivetoriais", version: "2026.1", items: 6 },
          ],
          activityCatalog: [
            "Levantamento de índice",
            "Tratamento",
            "Recuperação",
            "Ponto estratégico",
            "Delimitação de foco",
            "Pesquisa vetorial especial",
          ],
          territoryCount: territories.length,
          productCount: stock.length,
          origem: "MOCK_API",
        },
      });
    },
  );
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
    "/v1/:municipalityId/ciclos",
    requirePermission("planning:read"),
    (request, response) =>
      response.json({
        data: catalogData.ciclos.filter(
          (cycle) => cycle.municipalityId === request.user!.municipalityId,
        ),
      }),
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
    "/v1/:municipalityId/estoque",
    requirePermission("stock:read"),
    (request, response) =>
      response.json({
        data: catalogData.estoque.filter(
          (item) =>
            item.municipalityId === request.user!.municipalityId &&
            resourceInScope(request, item),
        ),
      }),
  );
  app.get(
    "/v1/:municipalityId/relatorios/diario",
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
      const requestedDate = request.query.data
        ? String(request.query.data)
        : undefined;
      if (requestedDate && !/^\d{4}-\d{2}-\d{2}$/.test(requestedDate))
        return response.status(400).json({
          error: {
            code: "INVALID_REPORT_DATE",
            message: "Informe a data no formato AAAA-MM-DD.",
          },
        });
      if (requestedDate && !isValidDateOnly(requestedDate))
        return response.status(400).json({
          error: {
            code: "INVALID_REPORT_DATE",
            message: "A data informada não existe no calendário.",
          },
        });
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
        return response.status(404).json({ error: "ACE não encontrado" });
      // ACEs consultam somente o próprio relatório; gestores podem informar
      // um ACE específico ou consultar o consolidado municipal.
      const aceId =
        request.user?.role === "AGENTE_CAMPO"
          ? request.user.id
          : requestedAceId;
      const reportCycleId =
        cicloId ?? defaultCycleId(request.user!.municipalityId);
      const cicloDoRelatorio = catalogData.ciclos.find(
        (cycle) =>
          cycle.id === reportCycleId &&
          cycle.municipalityId === request.user!.municipalityId,
      );
      if (
        requestedDate &&
        cicloDoRelatorio &&
        (requestedDate < cicloDoRelatorio.inicio ||
          requestedDate > cicloDoRelatorio.fim)
      ) {
        return response.status(400).json({
          error: {
            code: "REPORT_DATE_OUTSIDE_CYCLE",
            message:
              "A data selecionada está fora do período do ciclo informado.",
          },
        });
      }
      const snapshot = await operationalReportSnapshot(
        request.user!.municipalityId,
        reportCycleId,
        request,
      );
      const aceVisits = aceId
        ? snapshot.visits.filter((visit) => String(visit.aceId ?? "") === aceId)
        : snapshot.visits;
      const datasDisponiveis = [
        ...new Set(
          aceVisits
            .map((visit) =>
              String(visit.dataAtividade ?? visit.createdAt ?? "").slice(0, 10),
            )
            .filter(Boolean),
        ),
      ].sort();
      const todayInRecife = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Recife",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      const data = requestedDate ?? datasDisponiveis.at(-1) ?? todayInRecife;
      const visitas = data
        ? aceVisits.filter((visit) =>
            String(visit.dataAtividade ?? visit.createdAt).startsWith(data),
          )
        : aceVisits;
      const propertiesById = new Map(
        snapshot.properties.map((property) => [String(property.id), property]),
      );
      const shortPropertyType = (type: unknown) => {
        switch (String(type ?? "").toUpperCase()) {
          case "RESIDENCIAL":
            return "RES";
          case "PREDIO":
            return "PRD";
          case "COMERCIAL":
            return "COM";
          case "TERRENO":
            return "TB";
          case "ESCOLA":
            return "ESC";
          case "UBS":
            return "UBS";
          case "IGREJA":
            return "IGR";
          case "INDUSTRIAL":
            return "IND";
          case "PONTO_ESTRATEGICO":
            return "PE";
          default:
            return "OUT";
        }
      };
      const rows = visitas.map((visit) => {
        const property = propertiesById.get(String(visit.imovelId));
        const form = (visit.formulario ?? {}) as Record<string, unknown>;
        const deposits = (form.depositos ?? {
          A1: form.deposito_A1,
          A2: form.deposito_A2,
          B: form.deposito_B,
          C: form.deposito_C,
          D1: form.deposito_D1,
          D2: form.deposito_D2,
          E: form.deposito_E,
        }) as Record<string, unknown>;
        const activityDate = String(
          visit.dataAtividade ?? visit.createdAt ?? "",
        );
        return [
          property?.block ?? "",
          "",
          "",
          property?.street ?? "",
          property?.number ?? "",
          "",
          "",
          shortPropertyType(property?.type),
          form.horaEntrada ?? activityDate.slice(11, 16),
          visit.acesso === "REALIZADO" ? "N" : "R",
          visit.acesso === "RECUSA"
            ? "R"
            : visit.acesso === "FECHADO"
              ? "F"
              : "",
          ...["A1", "A2", "B", "C", "D1", "D2", "E"].map((key) =>
            Number(deposits[key] ?? 0),
          ),
          form.imovelInspecionado === true || form.imovelInspecionado === "S"
            ? "S"
            : "N",
          form.amostraInicial ?? 0,
          form.amostraFinal ?? 0,
          form.quantidadeTubitos ?? 0,
          form.depositosEliminados ?? 0,
          form.imovelTratado === true || form.imovelTratado === "S" ? "S" : "N",
          form.larvicida1Tipo ?? "",
          form.larvicida1Quantidade ?? 0,
          form.larvicida1Depositos ?? 0,
          form.larvicida2Tipo ?? "",
          form.larvicida2Quantidade ?? 0,
          form.perifocalTipo ?? "",
          form.perifocalCargas ?? 0,
        ];
      });
      const forms = visitas.map(
        (visit) => (visit.formulario ?? {}) as Record<string, unknown>,
      );
      const depositTypes = ["A1", "A2", "B", "C", "D1", "D2", "E"] as const;
      const depositValues = (form: Record<string, unknown>) => {
        const nested = (form.depositos ?? {}) as Record<string, unknown>;
        return depositTypes.map((type) =>
          Number(nested[type] ?? form[`deposito_${type}`] ?? 0),
        );
      };
      const depositsByType = depositTypes.map((_, index) =>
        forms.reduce((total, form) => total + depositValues(form)[index], 0),
      );
      const inspectedDeposits = depositsByType.reduce(
        (total, value) => total + value,
        0,
      );
      const samples = forms.reduce(
        (total, form) => total + Number(form.quantidadeTubitos ?? 0),
        0,
      );
      const treatedForms = forms.filter(
        (form) => form.imovelTratado === true || form.imovelTratado === "S",
      );
      const treated = treatedForms.length;
      const completedVisits = visitas.filter(
        (visit) => visit.acesso === "REALIZADO",
      );
      const refusals = visitas.filter(
        (visit) => visit.acesso === "RECUSA",
      ).length;
      const closed = visitas.filter(
        (visit) => visit.acesso === "FECHADO",
      ).length;
      const inspections = forms.filter(
        (form) =>
          form.imovelInspecionado === true || form.imovelInspecionado === "S",
      ).length;
      const countPropertyTypes = (types: string[]) =>
        completedVisits.filter((visit) =>
          types.includes(
            String(propertiesById.get(String(visit.imovelId))?.type ?? ""),
          ),
        ).length;
      const sumForm = (key: string) =>
        forms.reduce((total, form) => total + Number(form[key] ?? 0), 0);
      const uniqueFormText = (key: string) =>
        [
          ...new Set(
            forms.map((form) => String(form[key] ?? "")).filter(Boolean),
          ),
        ].join(" + ");
      const workedBlocks = [
        ...new Set(
          visitas
            .map((visit) => propertiesById.get(String(visit.imovelId))?.block)
            .filter((value): value is number => typeof value === "number"),
        ),
      ];
      const completedBlocks = workedBlocks.filter((block) => {
        const blockProperties = snapshot.properties.filter(
          (property) => property.block === block,
        );
        return (
          blockProperties.length > 0 &&
          blockProperties.every((property) =>
            visitas.some(
              (visit) =>
                visit.imovelId === property.id && visit.acesso === "REALIZADO",
            ),
          )
        );
      });
      const generatedAt = new Date().toISOString();
      const generationId = crypto.randomUUID();
      const localeDate = data.split("-").reverse().join("/");
      const neighborhoods = [
        ...new Set(
          visitas
            .map(
              (visit) =>
                propertiesById.get(String(visit.imovelId))?.neighborhood,
            )
            .filter((value): value is string => Boolean(value)),
        ),
      ];
      const zones = [
        ...new Set(
          neighborhoods
            .map(
              (name) =>
                catalogData.territorios.find(
                  (territory) =>
                    territory.municipalityId === request.user!.municipalityId &&
                    territory.nome === name,
                )?.zona,
            )
            .filter(
              (value): value is "Urbana" | "Rural" =>
                value === "Urbana" || value === "Rural",
            ),
        ),
      ];
      const zoneLabel =
        zones.length > 1 ? "Mista" : (zones[0] ?? "Não informado");
      const agentName = aceId
        ? (catalogData.usuarios.find((user) => user.id === aceId)?.nome ??
          aceId)
        : "Consolidado municipal";
      return response.json({
        data: {
          municipalityId: request.user!.municipalityId,
          cicloId: reportCycleId,
          data,
          visitas: visitas.length,
          retornos: snapshot.returns
            .filter((item) => !aceId || item.aceId === aceId)
            .filter((item) => String(item.createdAt ?? "").startsWith(data))
            .length,
          amostras: forms.filter(
            (form) => Number(form.quantidadeTubitos ?? 0) > 0,
          ).length,
          datasDisponiveis,
          aceId: aceId ?? null,
          origem: "MOCK",
          generatedAt,
          generationId,
          templateVersion: "resumo-diario-v1",
          parameters: {
            data,
            cicloId: reportCycleId,
            aceId: aceId ?? null,
            municipalityId: request.user!.municipalityId,
          },
          metadata: {
            municipio: municipalityName(request.user!.municipalityId),
            localidade:
              neighborhoods.join(", ") ||
              municipalityName(request.user!.municipalityId),
            categoria:
              zoneLabel === "Rural"
                ? "2–outros"
                : zoneLabel === "Mista"
                  ? "1/2–mista"
                  : "1–sede",
            zona: zoneLabel,
            tipo:
              zoneLabel === "Rural"
                ? "2–outros"
                : zoneLabel === "Mista"
                  ? "1/2–mista"
                  : "1–sede",
            concluida: visitas.length ? "S–sim" : "N–não",
            dataAtividade: localeDate,
            cicloAno: reportCycleId,
            agente: agentName,
            supervisor: "Gestor ACE",
          },
          totals: {
            properties: visitas.length,
            completed: completedVisits.length,
            refusals,
            closed,
            inspectedDeposits,
            samples,
            treated,
          },
          rows,
          fieldSummary: {
            propertiesByType: [
              countPropertyTypes(["RESIDENCIAL"]),
              countPropertyTypes(["COMERCIAL"]),
              countPropertyTypes(["TERRENO"]),
              countPropertyTypes(["PONTO_ESTRATEGICO"]),
              countPropertyTypes([
                "PREDIO",
                "ESCOLA",
                "UBS",
                "IGREJA",
                "INDUSTRIAL",
                "OUTRO",
              ]),
              completedVisits.length,
            ],
            properties: [
              treatedForms.filter(
                (form) =>
                  Number(form.larvicida1Quantidade ?? 0) +
                    Number(form.larvicida2Quantidade ?? 0) >
                  0,
              ).length,
              forms.filter((form) => Number(form.perifocalCargas ?? 0) > 0)
                .length,
              inspections,
              refusals + closed,
            ],
            samples: [samples],
            pending: [refusals, closed],
            depositsInspected: [...depositsByType, inspectedDeposits],
            depositsTreated: [
              sumForm("depositosEliminados"),
              uniqueFormText("larvicida1Tipo"),
              sumForm("larvicida1Quantidade"),
              sumForm("larvicida1Depositos"),
              uniqueFormText("larvicida2Tipo"),
              sumForm("larvicida2Quantidade"),
              sumForm("larvicida2Depositos"),
              sumForm("perifocalCargas"),
            ],
            adulticide: [
              uniqueFormText("perifocalTipo"),
              sumForm("perifocalCargas"),
            ],
            workedBlocks: workedBlocks.join(", ") || "—",
            completedBlocks: completedBlocks.join(", ") || "—",
          },
        },
      });
    },
  );
  const weeklyReportHandler = async (request: Request, response: Response) => {
    const cicloId = request.query.cicloId
      ? String(request.query.cicloId)
      : undefined;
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
    let startDate = startInput;
    let endDate = endInput;
    let period = requestedWeek ?? "";
    if (requestedWeek) {
      const [yearText, weekText] = requestedWeek.split("-W");
      const jan4 = new Date(Date.UTC(Number(yearText), 0, 4));
      const weekday = jan4.getUTCDay() || 7;
      const monday = new Date(jan4);
      monday.setUTCDate(
        jan4.getUTCDate() - weekday + 1 + (Number(weekText) - 1) * 7,
      );
      const sunday = new Date(monday);
      sunday.setUTCDate(monday.getUTCDate() + 6);
      startDate = monday.toISOString().slice(0, 10);
      endDate = sunday.toISOString().slice(0, 10);
    } else if (!startDate && !endDate) {
      const latest = aceVisits
        .map((visit) =>
          String(visit.dataAtividade ?? visit.createdAt ?? "").slice(0, 10),
        )
        .filter(Boolean)
        .sort()
        .at(-1);
      const base = new Date(
        `${latest ?? new Date().toISOString().slice(0, 10)}T12:00:00Z`,
      );
      const weekday = base.getUTCDay() || 7;
      base.setUTCDate(base.getUTCDate() - weekday + 1);
      const sunday = new Date(base);
      sunday.setUTCDate(base.getUTCDate() + 6);
      startDate = base.toISOString().slice(0, 10);
      endDate = sunday.toISOString().slice(0, 10);
    }
    startDate ??= endDate;
    endDate ??= startDate;
    if (startDate && endDate && startDate > endDate)
      return response.status(400).json({
        error: {
          code: "INVALID_REPORT_PERIOD",
          message: "Data inicial posterior à data final.",
        },
      });
    if (!period && startDate && endDate) period = `${startDate}/${endDate}`;
    const visitsInPeriod = aceVisits.filter((visit) => {
      const date = String(visit.dataAtividade ?? visit.createdAt ?? "").slice(
        0,
        10,
      );
      return (!startDate || date >= startDate) && (!endDate || date <= endDate);
    });
    const formTotals = summarizeVisitForms(visitsInPeriod);
    const byDate = new Map<
      string,
      {
        visitas: number;
        recusas: number;
        fechados: number;
        concluidas: number;
      }
    >();
    for (const visit of visitsInPeriod) {
      const date = String(visit.dataAtividade ?? visit.createdAt ?? "").slice(
        0,
        10,
      );
      const current = byDate.get(date) ?? {
        visitas: 0,
        recusas: 0,
        fechados: 0,
        concluidas: 0,
      };
      current.visitas += 1;
      if (visit.acesso === "RECUSA") current.recusas += 1;
      if (visit.acesso === "FECHADO") current.fechados += 1;
      if (visit.acesso === "REALIZADO") current.concluidas += 1;
      byDate.set(date, current);
    }
    const visitedInPeriod = new Set(
      visitsInPeriod.map((visit) => String(visit.imovelId)),
    );
    const assignedForAce = aceId
      ? snapshot.assignedProperties.filter(
          (property) => property.assignedAceId === aceId,
        )
      : snapshot.assignedProperties;
    const cobertura = assignedForAce.length
      ? Math.round(
          (assignedForAce.filter((property) => visitedInPeriod.has(property.id))
            .length /
            assignedForAce.length) *
            100,
        )
      : 0;
    return response.json({
      data: {
        municipalityId: request.user!.municipalityId,
        periodo: period,
        dataInicio: startDate,
        dataFim: endDate,
        aceId: aceId ?? null,
        visitas: visitsInPeriod.length,
        concluidas: visitsInPeriod.filter(
          (visit) => visit.acesso === "REALIZADO",
        ).length,
        recusas: visitsInPeriod.filter((visit) => visit.acesso === "RECUSA")
          .length,
        fechados: visitsInPeriod.filter((visit) => visit.acesso === "FECHADO")
          .length,
        totals: {
          properties: visitsInPeriod.length,
          inspectedDeposits: formTotals.inspectedDeposits,
          depositsByType: formTotals.depositsByType,
          samples: formTotals.samples,
          treated: formTotals.treated,
        },
        retornos: snapshot.returns
          .filter((item) => !aceId || item.aceId === aceId)
          .filter((item) => {
            const date = String(item.createdAt ?? "").slice(0, 10);
            return (
              (!startDate || date >= startDate) && (!endDate || date <= endDate)
            );
          }).length,
        cobertura,
        origem: "MOCK",
        generatedAt: new Date().toISOString(),
        generationId: crypto.randomUUID(),
        templateVersion: "resumo-semanal-v1",
        parameters: {
          municipalityId: request.user!.municipalityId,
          cicloId: cicloId ?? null,
          aceId: aceId ?? null,
          semana: requestedWeek ?? null,
          dataInicio: startDate ?? null,
          dataFim: endDate ?? null,
        },
        dias: [...byDate.entries()]
          .sort(([left], [right]) => left.localeCompare(right))
          .map(([data, totals]) => ({ data, ...totals })),
      },
    });
  };
  app.get(
    "/v1/:municipalityId/relatorios/semanal",
    requirePermission("reports:read"),
    weeklyReportHandler,
  );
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
    const formTotals = summarizeVisitForms(visits);
    const visitedPropertyIds = new Set(
      visits.map((visit) => String(visit.imovelId)),
    );
    const assignedForAce = aceId
      ? snapshot.assignedProperties.filter(
          (property) => property.assignedAceId === aceId,
        )
      : snapshot.assignedProperties;
    const cobertura = assignedForAce.length
      ? Math.round(
          (assignedForAce.filter((property) =>
            visitedPropertyIds.has(property.id),
          ).length /
            assignedForAce.length) *
            100,
        )
      : 0;
    return response.json({
      data: {
        municipalityId: request.user!.municipalityId,
        cicloId: reportCycleId,
        aceId: aceId ?? null,
        visitas: visits.length,
        concluidas: visits.filter((visit) => visit.acesso === "REALIZADO")
          .length,
        recusas: visits.filter((visit) => visit.acesso === "RECUSA").length,
        fechados: visits.filter((visit) => visit.acesso === "FECHADO").length,
        retornos: snapshot.returns.filter(
          (item) => !aceId || item.aceId === aceId,
        ).length,
        totals: {
          properties: visits.length,
          inspectedDeposits: formTotals.inspectedDeposits,
          depositsByType: formTotals.depositsByType,
          samples: formTotals.samples,
          treated: formTotals.treated,
        },
        cobertura,
        origem: "MOCK",
        generatedAt: new Date().toISOString(),
        generationId: crypto.randomUUID(),
        templateVersion: "resumo-ciclo-v1",
        parameters: {
          municipalityId: request.user!.municipalityId,
          cicloId: reportCycleId,
          aceId: aceId ?? null,
        },
      },
    });
  };
  app.get(
    "/v1/:municipalityId/relatorios/ciclo",
    requirePermission("reports:read"),
    cycleReportHandler,
  );
  app.get(
    "/v1/:municipalityId/relatorios/periodo",
    requirePermission("reports:read"),
    (request, response) => {
      const resolution = resolveReportPeriod.execute({
        period: String(request.query.periodo ?? ""),
        reference: String(request.query.referencia ?? ""),
        municipalityId: request.user!.municipalityId,
        aceId: request.query.aceId ? String(request.query.aceId) : undefined,
        cycles: municipalCatalog.cycles(),
      });
      if ("error" in resolution) {
        return response
          .status(resolution.status)
          .json({ error: resolution.error });
      }
      const delegatedRequest = Object.create(request) as Request;
      Object.defineProperty(delegatedRequest, "query", {
        value: resolution.query,
      });
      return resolution.report === "CICLO"
        ? cycleReportHandler(delegatedRequest, response)
        : weeklyReportHandler(delegatedRequest, response);
    },
  );
  app.get(
    "/v1/:municipalityId/ocorrencias",
    requirePermission("visits:read"),
    async (request, response) => {
      const propertyIds = await scopedPropertyIds(request);
      const visitIds = new Set(
        aceOperations
          .visits({ municipalityId: request.user!.municipalityId })
          .filter((visit) => propertyIds.has(String(visit.imovelId ?? "")))
          .map((visit) => visit.id),
      );
      return response.json({
        data: aceOperations
          .occurrences(undefined, request.user!.municipalityId)
          .filter((occurrence) => visitIds.has(String(occurrence.visitId))),
      });
    },
  );
  app.get(
    "/v1/:municipalityId/saneamento",
    requirePermission("territory:read"),
    async (request, response) => {
      const ownedNeighborhoods = new Set(
        (await getScopedProperties(request)).map(
          (property) => property.neighborhood,
        ),
      );
      return response.json({
        data: workflowOperations
          .sanitationRows(request.user!.municipalityId)
          .filter((item) => {
            const territory = catalogData.territorios.find(
              (candidate) =>
                candidate.municipalityId === item.municipalityId &&
                candidate.nome === item.bairro,
            );
            return Boolean(
              territory &&
                territoryInScope(request, territory) &&
                (request.user?.role !== "AGENTE_CAMPO" ||
                  ownedNeighborhoods.has(String(item.bairro))),
            );
          }),
      });
    },
  );
  app.post(
    "/v1/:municipalityId/saneamento",
    requirePermission("territory:manage"),
    validateBody(sanitationBodySchema, "Ocorrência ambiental inválida."),
    (request, response) => {
      const input = request.body as z.infer<typeof sanitationBodySchema>;
      const territory = catalogData.territorios.find(
        (item) =>
          item.id === input.territorioId &&
          item.municipalityId === request.user!.municipalityId,
      );
      if (!territory || !territoryInScope(request, territory))
        return response
          .status(404)
          .json({ error: "Território não encontrado." });
      const occurrence = workflowOperations.createSanitationOccurrence(
        { ...input, bairro: territory.nome },
        request.user!.municipalityId,
        request.user!.id,
        territory,
      );
      return response.status(201).json({ data: occurrence });
    },
  );
  app.patch(
    "/v1/:municipalityId/saneamento/:id/status",
    requirePermission("territory:manage"),
    validateBody(
      sanitationStatusBodySchema,
      "Atualização de ocorrência inválida.",
    ),
    (request, response) => {
      const occurrence = workflowOperations
        .sanitationRows(request.user!.municipalityId)
        .find((item) => item.id === request.params.id);
      const territory = occurrence
        ? catalogData.territorios.find(
            (item) =>
              item.municipalityId === occurrence.municipalityId &&
              item.nome === occurrence.bairro,
          )
        : undefined;
      if (!occurrence || !territory || !territoryInScope(request, territory))
        return response
          .status(404)
          .json({ error: "Ocorrência não encontrada." });
      const input = request.body as z.infer<typeof sanitationStatusBodySchema>;
      const updated = workflowOperations.updateSanitationStatus(
        String(request.params.id),
        request.user!.municipalityId,
        input.status,
        request.user!.id,
        input.observacao,
      );
      return response.json({ data: updated });
    },
  );
  app.get(
    "/v1/:municipalityId/estoque/movimentacoes",
    requirePermission("stock:read"),
    (request, response) =>
      response.json({
        data: workflowOperations
          .stockMovements(request.user!.municipalityId)
          .filter((row) =>
            resourceInScope(request, {
              secretariaId: String(row.secretariaId ?? ""),
              unidadeId: String(row.unidadeId ?? ""),
            }),
          ),
        municipalityId: request.user!.municipalityId,
      }),
  );
  app.post(
    "/v1/:municipalityId/estoque/movimentacoes",
    requirePermission("stock:manage"),
    validateBody(stockMovementBodySchema, "Movimentação de estoque inválida."),
    (request, response) => {
      const input = request.body as z.infer<typeof stockMovementBodySchema>;
      const product = catalogData.estoque.find(
        (item) =>
          item.id === input.produtoId &&
          item.municipalityId === request.user!.municipalityId &&
          resourceInScope(request, item),
      );
      if (!product)
        return response.status(404).json({ error: "Produto não encontrado." });
      const movement = workflowOperations.recordStockMovement(
        { ...product },
        input,
        request.user!.municipalityId,
        request.user!.id,
      );
      if (!movement)
        return response.status(409).json({
          error: {
            code: "INSUFFICIENT_STOCK",
            message: "A movimentação deixaria o saldo abaixo de zero.",
          },
        });
      return response.status(201).json({ data: movement });
    },
  );
  app.get(
    "/v1/:municipalityId/planejamento/ciclos",
    requirePermission("planning:read"),
    (request, response) => {
      const requestedYear = Number(
        request.query.ano ?? new Date().getFullYear(),
      );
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
      const cycles = municipalCatalog.ensureCyclesForYear(
        municipalityId,
        requestedYear,
      );
      return response.json({ data: cycles });
    },
  );
  app.get(
    "/v1/:municipalityId/planejamento/ciclos/:id/acoes",
    requirePermission("planning:read"),
    (request, response) => {
      const cycleId = String(request.params.id);
      if (!cycleBelongsToMunicipality(cycleId, request.user!.municipalityId))
        return response.status(404).json({ error: "Ciclo não encontrado" });
      return response.json({
        data: workflowOperations.cycleActions(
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
    (request, response) => {
      const input = request.body as z.infer<typeof cycleBodySchema>;
      if (input.fim < input.inicio)
        return response.status(400).json({
          error: {
            code: "INVALID_DATE_RANGE",
            message: "O fim deve ser posterior ao início.",
          },
        });
      const cycle = workflowOperations.createCycle(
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
    (request, response) => {
      const cycle = workflowOperations.updateCycle(
        String(request.params.id),
        request.body as Record<string, unknown>,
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
    (request, response) => {
      const cycle = workflowOperations.publishCycle(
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
    (request, response) => {
      const cycleId = String(request.params.id);
      const municipalityId = request.user!.municipalityId;
      if (!cycleBelongsToMunicipality(cycleId, municipalityId))
        return response.status(404).json({ error: "Ciclo não encontrado." });
      const input = request.body as z.infer<typeof cycleActionBodySchema>;
      const territoryId = input.territorioId ?? input.bairroId;
      const territory = territoryId
        ? catalogData.territorios.find(
            (item) =>
              item.id === territoryId && item.municipalityId === municipalityId,
          )
        : undefined;
      const ace = input.aceId
        ? catalogData.usuarios.find(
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
      const action = workflowOperations.addCycleAction(
        cycleId,
        input,
        municipalityId,
        request.user!.id,
      );
      return response.status(201).json({ data: action });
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
            ultimaVisita: normalizeVisit(
              aceOperations.latestVisit(
                property.id,
                request.user!.municipalityId,
              ),
            ),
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
  app.post(
    "/v1/:municipalityId/visitas",
    requirePermission("visits:write"),
    validateBody(visitBodySchema, "Ficha de visita inválida."),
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
        { ...request.body, imovelId: property.id, operationUuid },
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
      return response.json({
        data: aceOperations
          .visits({
            aceId:
              request.user?.role === "AGENTE_CAMPO"
                ? request.user.id
                : requestedAceId,
            propertyId: request.query.imovelId
              ? String(request.query.imovelId)
              : undefined,
            municipalityId: request.user!.municipalityId,
          })
          .filter(
            (visit) =>
              propertyIds.has(String(visit.imovelId ?? "")) &&
              (request.user?.role !== "AGENTE_CAMPO" ||
                visit.aceId === request.user.id) &&
              (!cicloId ||
                String(
                  visit.cicloId ?? defaultCycleId(request.user!.municipalityId),
                ) === cicloId),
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
  app.get(
    "/v1/:municipalityId/visitas/:id/ocorrencias",
    requirePermission("visits:read"),
    async (request, response) => {
      const visit = await visitBelongsToRequest(
        String(request.params.id),
        request,
      );
      if (!visit)
        return response.status(404).json({ error: "Visita não encontrada" });
      return response.json({
        data: aceOperations.occurrences(
          String(request.params.id),
          request.user!.municipalityId,
        ),
      });
    },
  );
  app.post(
    "/v1/:municipalityId/visitas/:id/ocorrencias",
    requirePermission("visits:write"),
    validateBody(occurrenceBodySchema, "Ocorrência inválida."),
    async (request, response) => {
      const visit = await visitBelongsToRequest(
        String(request.params.id),
        request,
      );
      if (!visit)
        return response.status(404).json({ error: "Visita não encontrada" });
      return response.status(201).json({
        data: aceOperations.createOccurrence(
          String(request.params.id),
          request.body,
          request.user!.municipalityId,
        ),
      });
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
  app.get(
    "/v1/:municipalityId/usuarios/aces/:id/historico",
    requirePermission("reports:read"),
    async (request, response) => {
      const aceId = String(request.params.id);
      const cicloId = request.query.cicloId
        ? String(request.query.cicloId)
        : undefined;
      if (
        cicloId &&
        !cycleBelongsToMunicipality(cicloId, request.user!.municipalityId)
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      if (
        !catalogData.usuarios.some(
          (user) =>
            user.id === aceId &&
            user.funcao === "CAMPO" &&
            userInScope(request, user),
        )
      )
        return response.status(404).json({ error: "ACE não encontrado" });
      if (request.user?.role === "AGENTE_CAMPO" && aceId !== request.user.id)
        return response.status(404).json({ error: "ACE não encontrado" });
      const visits = aceOperations
        .visitsByAce(aceId, request.user!.municipalityId)
        .filter(
          (visit) =>
            !cicloId ||
            String(
              visit.cicloId ?? defaultCycleId(request.user!.municipalityId),
            ) === cicloId,
        );
      const visited = new Set(visits.map((item) => item.imovelId)).size;
      const properties = (
        await propertyQueries.list.execute({
          assignedAceId: aceId,
          municipalityId: request.user!.municipalityId,
        })
      ).filter(
        (property) =>
          property.municipalityId === request.user!.municipalityId &&
          resourceInScope(request, property),
      );
      const atribuidos = properties.length;
      return response.json({
        data: {
          municipalityId: request.user!.municipalityId,
          aceId,
          visitas: visits,
          visitados: visited,
          atribuidos,
          pendentes: Math.max(0, atribuidos - visited),
          cobertura: atribuidos ? Math.round((visited / atribuidos) * 100) : 0,
          retornos: aceOperations.returns({
            aceId,
            cicloId,
            municipalityId: request.user!.municipalityId,
          }),
        },
      });
    },
  );
  app.get(
    "/v1/:municipalityId/me/historico",
    requirePermission("visits:read"),
    async (request, response) => {
      const aceId = request.user?.id ?? "";
      const cicloId = request.query.cicloId
        ? String(request.query.cicloId)
        : undefined;
      if (
        cicloId &&
        !cycleBelongsToMunicipality(cicloId, request.user!.municipalityId)
      )
        return response.status(404).json({ error: "Ciclo não encontrado" });
      const data = request.query.data ? String(request.query.data) : undefined;
      const semana = request.query.semana
        ? String(request.query.semana)
        : undefined;
      const isoWeek = (value: string) => {
        const date = new Date(`${value.slice(0, 10)}T12:00:00Z`);
        if (Number.isNaN(date.getTime())) return "";
        const thursday = new Date(date);
        thursday.setUTCDate(date.getUTCDate() + 4 - (date.getUTCDay() || 7));
        const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
        const week = Math.ceil(
          ((thursday.getTime() - yearStart.getTime()) / 86400000 + 1) / 7,
        );
        return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
      };
      const visits = aceOperations
        .visitsByAce(aceId, request.user!.municipalityId)
        .filter((visit) => {
          if (visit.aceId !== request.user!.id) return false;
          if (cicloId && String(visit.cicloId ?? "") !== cicloId) return false;
          const date = String(visit.dataAtividade ?? visit.createdAt ?? "");
          if (data && !date.startsWith(data)) return false;
          if (semana && isoWeek(date) !== semana) return false;
          return true;
        });
      const properties = (
        await propertyQueries.list.execute({
          assignedAceId: aceId,
          municipalityId: request.user!.municipalityId,
        })
      ).filter(
        (property) =>
          property.municipalityId === request.user!.municipalityId &&
          resourceInScope(request, property),
      );
      return response.json({
        data: {
          municipalityId: request.user!.municipalityId,
          aceId,
          visitas: visits,
          retornos: aceOperations.returns({
            aceId,
            cicloId,
            municipalityId: request.user!.municipalityId,
          }),
          atribuidos: properties.length,
          visitados: new Set(visits.map((visit) => visit.imovelId)).size,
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
      const properties = assignedProperties
        .map((property) => ({
          property,
          latestVisit: aceOperations.latestVisit(
            property.id,
            request.user!.municipalityId,
          ),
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
  app.post(
    "/v1/:municipalityId/sincronizacao",
    requirePermission("visits:write"),
    validateBody(
      synchronizationBodySchema,
      "Operação de sincronização inválida.",
    ),
    (request, response) => {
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
  app.get(
    "/v1/:municipalityId/estoque/consumo",
    requirePermission("stock:read"),
    async (request, response) => {
      const propertyIds = await scopedPropertyIds(request);
      return response.json({
        data: aceOperations
          .visits({ municipalityId: request.user!.municipalityId })
          .filter(
            (visit) =>
              (propertyIds.has(String(visit.imovelId ?? "")) &&
                Number(visit.larvicida1Quantidade ?? 0) > 0) ||
              (propertyIds.has(String(visit.imovelId ?? "")) &&
                Number(visit.larvicida2Quantidade ?? 0) > 0),
          )
          .map((visit) => ({
            municipalityId: request.user!.municipalityId,
            visitaId: visit.id,
            imovelId: visit.imovelId,
            aceId: visit.aceId,
            larvicida1Tipo: visit.larvicida1Tipo ?? "",
            larvicida1Quantidade: Number(visit.larvicida1Quantidade ?? 0),
            larvicida2Tipo: visit.larvicida2Tipo ?? "",
            larvicida2Quantidade: Number(visit.larvicida2Quantidade ?? 0),
          })),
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
  app.use("/v1", (_request, response) =>
    response.status(404).json({ error: "Rota não encontrada" }),
  );
  app.use(apiErrorHandler);
  return app;
}

/** Nome explícito para integração com bootstrap e testes HTTP. */
export const buildApp = createApi;
