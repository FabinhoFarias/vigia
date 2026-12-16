import { createApiRouteServices } from "../hosts/http-services";
import express, { type Express, type Request, type Response } from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import crypto from "node:crypto";
import { z } from "zod";
import type { ApiUseCases } from "../modules/gestao";
import {
  authenticate,
  requirePermission,
} from "../core/adapters/http/security";
import {
  auditAuthenticatedRequest,
  auditIdentityEvent,
} from "../core/adapters/http/request-audit";
import { loginClientKeyFromAddress } from "../core/adapters/http/client-key";
import * as requestSchemas from "../core/adapters/http/request-schemas";
import { apiErrorHandler } from "../core/adapters/http/error-handler";
import { requireLicensedModule } from "../core/adapters/http/module-entitlement-middleware";
import { tenantRequestContext } from "../core/adapters/http/request-context";
import {
  platformModuleCodes,
  type PlatformModuleCode,
} from "../core/domain/module-entitlement";
import {
  requestContext,
  validateBody,
} from "../core/adapters/http/request-context";
import type { RouteUtilities } from "../http-contracts";
import type { ModuleHttpRegistrationContext } from "../core/adapters/http/module-http-context";
import { InMemoryDomainEventBus } from "../core/adapters/mock/in-memory-domain-event-bus";
import type { ModuleDriverModes } from "../core/domain/module-driver-mode";
import { mockModuleDriverModes } from "../core/domain/module-driver-mode";
import { registerRoutes as registerHealthRoutes } from "./routes/health.routes";
import { registerCacheRoutes } from "./routes/cache.routes";
import {
  registerPublicIdentityModule,
  registerDemoRoleSwitchModule,
  registerMunicipalIdentityModule,
} from "./routes/auth.routes";
import { registerAdminModule } from "./routes/admin.routes";
import { registerTerritoriosModule } from "../modules/territorios";
import { registerCampoModule } from "../modules/campo";
import { registerLaboratorioModule } from "../modules/laboratorio";
import { registerEstoqueModule } from "../modules/estoque";
import { registerGestaoModule } from "../modules/gestao";

export interface ApiHostOptions {
  enabledModules?: readonly PlatformModuleCode[];
  moduleModes?: ModuleDriverModes;
  moduleDatabase?: unknown;
}

export function createApi(
  dependencies: ApiUseCases,
  options: ApiHostOptions = {},
): Express {
  const { identity, loginAttempts } = dependencies;
  const app = express();
  const trustedProxyHops = Number(
    process.env.TRUST_PROXY_HOPS ?? (process.env.VERCEL ? 1 : 0),
  );
  app.set("trust proxy", trustedProxyHops > 0 ? trustedProxyHops : false);
  app.use(requestContext);
  app.use("/v1", auditAuthenticatedRequest);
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
        return response
          .status(426)
          .json({ error: "Esta operação exige uma conexão segura HTTPS." });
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
  const utilities: RouteUtilities = {
    crypto,
    z,
    requirePermission,
    validateBody,
    ...requestSchemas,
  };
  const enabledModules = new Set(options.enabledModules ?? platformModuleCodes);
  registerHealthRoutes(app, options.moduleModes ?? mockModuleDriverModes);
  registerPublicIdentityModule(app, dependencies, utilities);
  app.use("/v1", authenticate(identity.verifyAccessToken.bind(identity)));
  app.use("/v1", tenantRequestContext);
  registerDemoRoleSwitchModule(app, dependencies, utilities);
  app.use("/v1/:municipalityId", (request, response, next) => {
    if (
      request.params.municipalityId !== request.user?.municipalityId ||
      !request.tenantContext?.plataformaId ||
      !dependencies.moduleEntitlementGuard?.platformMatches(
        request.params.municipalityId,
        request.tenantContext.plataformaId,
      )
    )
      return response.status(404).json({ error: "Rota não encontrada" });
    return next();
  });
  registerCacheRoutes(app, dependencies, requirePermission);
  const licensed = (moduleCode: PlatformModuleCode) =>
    requireLicensedModule(
      dependencies.moduleEntitlementGuard,
      moduleCode,
      enabledModules,
    );
  for (const [path, moduleCode] of [
    ["/v1/:municipalityId/territorios", "TERRITORIOS"],
    ["/v1/:municipalityId/quarteiroes", "TERRITORIOS"],
    ["/v1/:municipalityId/imoveis", "TERRITORIOS"],
    ["/v1/:municipalityId/atribuicoes", "TERRITORIOS"],
    ["/v1/:municipalityId/cobertura", "GESTAO"],
    ["/v1/:municipalityId/mapas", "TERRITORIOS"],
    ["/v1/:municipalityId/hotspots", "GESTAO"],
    ["/v1/:municipalityId/ingestao", "TERRITORIOS"],
    ["/v1/:municipalityId/visitas", "CAMPO"],
    ["/v1/:municipalityId/retornos", "CAMPO"],
    ["/v1/:municipalityId/sincronizacao", "CAMPO"],
    ["/v1/:municipalityId/fichas-manuais", "CAMPO"],
    ["/v1/:municipalityId/expedientes", "CAMPO"],
    ["/v1/:municipalityId/amostras", "LABORATORIO"],
    ["/v1/:municipalityId/laboratorio", "LABORATORIO"],
    ["/v1/:municipalityId/estoque", "ESTOQUE"],
    ["/v1/:municipalityId/planejamento", "GESTAO"],
    ["/v1/:municipalityId/ciclos", "GESTAO"],
    ["/v1/:municipalityId/ocorrencias", "GESTAO"],
    ["/v1/:municipalityId/saneamento", "GESTAO"],
    ["/v1/:municipalityId/relatorios", "GESTAO"],
    ["/v1/:municipalityId/priorizacao", "GESTAO"],
    ["/v1/:municipalityId/diagnostico", "GESTAO"],
  ] as const) {
    app.use(path, licensed(moduleCode));
  }
  registerMunicipalIdentityModule(app, dependencies, utilities);
  registerAdminModule(app, dependencies, utilities);
  const routeServices = createApiRouteServices(dependencies, utilities);
  const moduleContext: ModuleHttpRegistrationContext = {
    app,
    database: options.moduleDatabase,
    eventBus: dependencies.domainEventBus ?? new InMemoryDomainEventBus(),
    driverModes: options.moduleModes ?? mockModuleDriverModes,
    entitlementMiddleware: (moduleCode) =>
      licensed(moduleCode as PlatformModuleCode),
    authenticate: authenticate(identity.verifyAccessToken.bind(identity)),
    paginate: <T>(items: readonly T[], page: number, limit: number) => ({
      items: items.slice((page - 1) * limit, page * limit),
      page,
      limit,
      total: items.length,
    }),
    respondError: (response, status, code, message) => {
      response.status(status).json({ error: { code, message } });
    },
    requestId: (request) => String(request.header("x-request-id") ?? ""),
  };
  registerTerritoriosModule(moduleContext, { services: routeServices });
  registerGestaoModule(moduleContext, {
    services: routeServices,
    enabled: enabledModules.has("GESTAO"),
    occurrencesEnabled:
      enabledModules.has("GESTAO") || enabledModules.has("CAMPO"),
  });
  if (enabledModules.has("ESTOQUE"))
    registerEstoqueModule(moduleContext, { services: routeServices });
  if (enabledModules.has("CAMPO"))
    registerCampoModule(moduleContext, { services: routeServices });
  if (enabledModules.has("LABORATORIO"))
    registerLaboratorioModule(moduleContext, { services: routeServices });
  app.use("/v1", (_request, response) =>
    response.status(404).json({ error: "Rota não encontrada" }),
  );
  app.use(apiErrorHandler);
  return app;
}
export const buildApp = createApi;
