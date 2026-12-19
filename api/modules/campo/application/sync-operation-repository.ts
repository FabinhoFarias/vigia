import type { IdempotentResult } from "../../../core/application/ports/idempotency";
import type {
  SynchronizeOperationInput,
  SyncOperationRecord,
} from "./contracts";

export interface SyncOperationRepository {
  synchronize(
    operationUuid: string,
    payload: SynchronizeOperationInput,
    municipalityId: string,
  ): Promise<IdempotentResult<SyncOperationRecord>>;
  findByOperationUuid(
    operationUuid: string,
    municipalityId: string,
  ): Promise<SyncOperationRecord | null>;
  list(municipalityId: string): Promise<readonly SyncOperationRecord[]>;
}
