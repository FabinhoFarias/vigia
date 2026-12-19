import type { ApiRouteServices } from "../../http-contracts";
import type { ModuleHttpRegistrationContext } from "../../core/adapters/http/module-http-context";
import { registerRoutes } from "./adapters/http/routes";
import type { AceOperationsRepository } from "./application/ace-operations-repository";
export type { AceOperations } from "./application/ace-operations";
export { AceOperationUseCases } from "./application/ace-operations";
export type { SyncOperationRepository } from "./application/sync-operation-repository";
export { RelationalMockSyncOperationRepository } from "./adapters/mock/relational-mock-sync-operation-repository";
export { InMemoryAttachmentStorageAdapter } from "./adapters/mock/in-memory-attachment-storage-adapter";
export type {
  AttachmentStoragePort,
  StoreAttachmentInput,
  StoredAttachment,
} from "./application/attachment-storage-port";
export type { AceOperationsRepository } from "./application/ace-operations-repository";
import type { StockDeductionPort } from "./application/stock-deduction-port";
import type { VisitWriter } from "./application/visit-writer";
import type { SyncOperationRepository } from "./application/sync-operation-repository";
import type { AttachmentStoragePort } from "./application/attachment-storage-port";

export const campoModule = {
  codigo: "CAMPO",
  paths: ["/visitas", "/expedientes", "/retornos", "/sincronizacao"],
} as const;

export interface CampoOverrides {
  services: ApiRouteServices;
}

/** Entradas tipadas para conectar o adapter real de Campo na Fase 2. */
export interface CampoModuleOverrides {
  visitWriter: VisitWriter;
  aceOperationsRepository: AceOperationsRepository;
  stockDeductionPort: StockDeductionPort;
  syncOperationRepository: SyncOperationRepository;
  attachmentStoragePort?: AttachmentStoragePort;
}

export function registerCampoModule(
  context: ModuleHttpRegistrationContext,
  overrides: CampoOverrides,
) {
  registerRoutes(context.app, overrides.services);
}

export type { FieldVisit, FieldVisitOutcome } from "./domain/field-visit";
export type { VisitWriter } from "./application/visit-writer";
export type {
  DoseMinistrada,
  StockDeductionPort,
} from "./application/stock-deduction-port";
export { ConfiguredStockDeductionAdapter } from "./adapters/mock/configured-stock-deduction-adapter";
export { InternalStockDeductionAdapter } from "./adapters/mock/internal-stock-deduction-adapter";
export { NoOpStockDeductionAdapter } from "./adapters/mock/noop-stock-deduction-adapter";
export { OutboxWebhookStockAdapter } from "./adapters/mock/outbox-webhook-stock-adapter";
export * from "./application/ace-operations-repository";
export * from "./domain/visit";
export { createFieldRouteHelpers } from "./adapters/http/field-route-helpers";
