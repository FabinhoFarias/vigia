import type { IdempotentResult } from "../../../core/application/ports/idempotency";
import type { OperationalRecord } from "../../../core/domain/operational-record";

export interface SyncOperationRepository {
  synchronize(
    operationUuid: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): Promise<IdempotentResult<OperationalRecord>>;
  findByOperationUuid(
    operationUuid: string,
    municipalityId: string,
  ): Promise<OperationalRecord | null>;
  list(municipalityId: string): Promise<readonly OperationalRecord[]>;
}
