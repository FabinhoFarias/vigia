export const laboratorioModule = {
  codigo: "LABORATORIO",
  paths: ["/amostras", "/laboratorio/amostras"],
} as const;

export { registerRoutes as registerHttpRoutes } from "./adapters/http/routes";

export type { LaboratorySample, SampleState } from "./domain/sample";
export type { LaboratorySampleRepository } from "./application/sample-repository";
export { RelationalMockLaboratorySampleRepository } from "./adapters/mock/relational-laboratory-sample-repository";
