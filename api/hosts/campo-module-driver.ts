import type { TransactionPort } from "../core/application/transaction-port";
import { PrismaAttachmentReferenceRepository } from "../database/prisma-adapters/prisma-attachment-reference-repository";
import { PrismaAceOperationsRepository } from "../database/prisma-adapters/prisma-ace-operations-repository";
import { PrismaSyncOperationRepository } from "../database/prisma-adapters/prisma-sync-operation-repository";
import { PrismaTransactionManager } from "../database/prisma-adapters/prisma-transaction-manager";
import type { AceOperationsRepository } from "../modules/campo/application/ace-operations-repository";
import { AceOperationUseCases } from "../modules/campo/application/ace-operations";
import type { AttachmentStoragePort } from "../modules/campo/application/attachment-storage-port";
import type { SyncOperationRepository } from "../modules/campo/application/sync-operation-repository";
import type { ModuleDriver } from "./hybrid-composition";

export interface CampoModuleDriverDependencies {
  aceOperationsRepository?: AceOperationsRepository;
  syncOperations?: SyncOperationRepository;
  attachmentStorage?: AttachmentStoragePort;
  transaction?: TransactionPort;
}

/** Fornece as portas de Campo persistidas no PostgreSQL no modo real. */
export function createCampoModuleDriver(
  dependencies: CampoModuleDriverDependencies = {},
): ModuleDriver {
  const syncOperations =
    dependencies.syncOperations ?? new PrismaSyncOperationRepository();
  const aceOperationsRepository =
    dependencies.aceOperationsRepository ??
    new PrismaAceOperationsRepository(syncOperations);
  const attachmentStorage =
    dependencies.attachmentStorage ?? new PrismaAttachmentReferenceRepository();
  const transaction =
    dependencies.transaction ?? new PrismaTransactionManager();

  return {
    module: "CAMPO",
    createDependencies: () => ({
      aceOperations: new AceOperationUseCases(
        aceOperationsRepository,
        transaction,
      ),
      syncOperations,
      attachmentStorage,
    }),
  };
}
