import { createMockDatabase } from "../../database/mock/create-mock-database";
import { RelationalMockStockRepository } from "../../modules/estoque/adapters/mock/relational-mock-stock-repository";
import { RelationalMockLaboratorySampleRepository } from "../../modules/laboratorio/adapters/mock/relational-laboratory-sample-repository";
import { RelationalMockPlanningCycleWrites } from "../../modules/gestao/adapters/mock/relational-mock-planning-cycle-writes";
import { RelationalMockSanitationRepository } from "../../modules/gestao/adapters/mock/relational-mock-sanitation-repository";
import { InMemoryAceOperationsRepository } from "../../modules/campo/adapters/mock/mock-ace-operations-repository";
import { RelationalMockSyncOperationRepository } from "../../modules/campo/adapters/mock/relational-mock-sync-operation-repository";
import { InMemoryAttachmentStorageAdapter } from "../../modules/campo/adapters/mock/in-memory-attachment-storage-adapter";
import { RelationalMockTerritoryReader } from "../../modules/territorios/adapters/mock/relational-territory-reader";
import { stockRepositoryContract } from "./ports/stock-repository.contract";
import { laboratorySampleRepositoryContract } from "./ports/laboratory-sample-repository.contract";
import { planningCycleRepositoryContract } from "./ports/planning-cycle-repository.contract";
import { sanitationRepositoryContract } from "./ports/sanitation-repository.contract";
import { campoOperationsContract } from "./ports/campo-operations.contract";
import { territoryReaderContract } from "./ports/territory-reader.contract";

const database = () => createMockDatabase();

stockRepositoryContract(() => new RelationalMockStockRepository(database()));
laboratorySampleRepositoryContract(
  () => new RelationalMockLaboratorySampleRepository(database()),
);
planningCycleRepositoryContract(
  () => new RelationalMockPlanningCycleWrites(database()),
);
sanitationRepositoryContract(
  () => new RelationalMockSanitationRepository(database()),
);
campoOperationsContract(() => {
  const db = database();
  return {
    ace: new InMemoryAceOperationsRepository(db),
    sync: new RelationalMockSyncOperationRepository(db),
    storage: new InMemoryAttachmentStorageAdapter(),
  };
});
territoryReaderContract(() => new RelationalMockTerritoryReader(database()));
