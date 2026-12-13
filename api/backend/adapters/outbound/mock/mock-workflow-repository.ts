import type { WorkflowRepository } from "../../../application/ports/outbound/workflow-repository";
import {
  InMemoryWorkflowOperationsStore,
  type WorkflowMemoryStoreSeed,
} from "../../../../database/mock/stores/workflow-memory-store";
import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";

/** Adapter do workflow em memória, sem singleton compartilhado. */
export class MockWorkflowRepository
  extends InMemoryWorkflowOperationsStore
  implements WorkflowRepository
{
  constructor(
    database: InMemoryMockDatabase,
    seed: WorkflowMemoryStoreSeed = {},
  ) {
    super(database, seed);
  }
}
