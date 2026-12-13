import type { Express } from "express";
import type { ApiUseCases } from "../../backend/application/ports/inbound/api-use-cases";
import type { RouteUtilities } from "../../http-contracts";
import { createApiRouteServices } from "../gestao";
import { registerRoutes } from "./adapters/http/routes";

export const laboratorioModule = {
  codigo: "LABORATORIO",
  paths: ["/amostras", "/laboratorio/amostras"],
} as const;

export function registerLaboratorioModule(
  app: Express,
  dependencies: ApiUseCases,
  utilities: RouteUtilities,
) {
  registerRoutes(app, createApiRouteServices(dependencies, utilities));
}

export type { LaboratorySample, SampleState } from "./domain/sample";
export type { LaboratorySampleRepository } from "./application/sample-repository";
export { RelationalMockLaboratorySampleRepository } from "./adapters/mock/relational-laboratory-sample-repository";
