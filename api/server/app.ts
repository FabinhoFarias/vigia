import express, { type Express, type Request, type Response } from "express";
import helmet from "helmet";
import cors from "cors";
import { rateLimit } from "express-rate-limit";
import crypto from "node:crypto";
import { z } from "zod";
import type { ApiUseCases } from "../backend/application/ports/inbound/api-use-cases";
import { summarizeVisitForms } from "../backend/domain/reporting/visit-form-summary";
import { authenticate, requirePermission } from "./security";
import { auditAuthenticatedRequest, auditIdentityEvent } from "./request-audit";
import { loginClientKeyFromAddress } from "./client-key";
import * as requestSchemas from "./request-schemas";
import { apiErrorHandler } from "./error-handler";
import { requestContext, validateBody } from "./request-context";
import { createApiRouteContext } from "./routes/route-context";
import type { RouteUtilities } from "./routes/route-utilities";
import { registerRoutes as registerHealthRoutes } from "./routes/health.routes";
import {
  registerPublicAuthRoutes,
  registerRoleSwitchRoute,
  registerMunicipalAuthRoutes,
} from "./routes/auth.routes";
import { registerRoutes as registerAdminRoutes } from "./routes/admin.routes";
import { registerRoutes as registerTerritoryRoutes } from "./routes/territories.routes";
import { registerRoutes as registerVisitRoutes } from "./routes/visits.routes";
import { registerRoutes as registerLaboratoryRoutes } from "./routes/laboratory.routes";
import { registerRoutes as registerInventoryRoutes } from "./routes/inventory.routes";
import { registerRoutes as registerPlanningRoutes } from "./routes/planning.routes";
import { registerRoutes as registerOccurrenceRoutes } from "./routes/occurrences.routes";
import { registerRoutes as registerReportRoutes } from "./routes/reports.routes";

export function createApi(dependencies: ApiUseCases): Express {
  const { identity, loginAttempts } = dependencies;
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
    summarizeVisitForms,
    requirePermission,
    validateBody,
    ...requestSchemas,
  };
  const routeContext = createApiRouteContext(dependencies, utilities);
  registerHealthRoutes(app, routeContext);
  registerPublicAuthRoutes(app, routeContext);
  app.use("/v1", authenticate(identity.verifyAccessToken.bind(identity)));
  app.use("/v1", auditAuthenticatedRequest);
  registerRoleSwitchRoute(app, routeContext);
  app.use("/v1/:municipalityId", (request, response, next) => {
    if (request.params.municipalityId !== request.user?.municipalityId)
      return response.status(404).json({ error: "Rota não encontrada" });
    return next();
  });
  registerMunicipalAuthRoutes(app, routeContext);
  registerAdminRoutes(app, routeContext);
  registerTerritoryRoutes(app, routeContext);
  registerPlanningRoutes(app, routeContext);
  registerReportRoutes(app, routeContext);
  registerOccurrenceRoutes(app, routeContext);
  registerInventoryRoutes(app, routeContext);
  registerVisitRoutes(app, routeContext);
  registerLaboratoryRoutes(app, routeContext);
  app.use("/v1", (_request, response) =>
    response.status(404).json({ error: "Rota não encontrada" }),
  );
  app.use(apiErrorHandler);
  return app;
}

export const buildApp = createApi;
