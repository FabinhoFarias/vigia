import type { IdempotentResult } from "../../../core/application/ports/idempotency";
import type { SynchronizationInput, SynchronizationRecord } from "./contracts";

export interface SyncOperationRepository {
  synchronize(
    operationUuid: string,
    payload: SynchronizationInput,
    municipalityId: string,
  ): Promise<IdempotentResult<SynchronizationRecord>>;
  findByOperationUuid(
    operationUuid: string,
    municipalityId: string,
  ): Promise<SynchronizationRecord | null>;
  list(municipalityId: string): Promise<readonly SynchronizationRecord[]>;
}
