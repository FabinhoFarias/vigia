import type { Express, RequestHandler } from "express";
import type { DomainEventBus } from "../../application/domain-event-bus";
import type { ModuleDriverModes } from "../../domain/module-driver-mode";
import type { Request, Response } from "express";

/** Contexto neutro fornecido ao registrar módulos HTTP. */
export interface ModuleHttpRegistrationContext {
  app: Express;
  /** Conexão opaca: cada módulo a interpreta por meio do seu próprio adapter. */
  database?: unknown;
  eventBus: DomainEventBus;
  driverModes: ModuleDriverModes;
  entitlementMiddleware: (moduleCode: string) => RequestHandler;
  authenticate: RequestHandler;
  paginate: <T>(
    items: readonly T[],
    page: number,
    limit: number,
  ) => { items: T[]; page: number; limit: number; total: number };
  respondError: (
    response: Response,
    status: number,
    code: string,
    message: string,
  ) => void;
  requestId: (request: Request) => string;
}
