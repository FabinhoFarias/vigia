import type { IdempotentResult } from "../../../core/application/ports/idempotency";
import type { OperationalRecord } from "../../../core/domain/operational-record";

/** Porta de operações do ACE; toda leitura e escrita é escopada por prefeitura. */
export interface AceOperationsRepository {
  createVisit(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
    operationUuid: string,
  ): Promise<IdempotentResult<OperationalRecord>>;
  visit(id: string, municipalityId: string): Promise<OperationalRecord | null>;
  visits(filters: {
    municipalityId: string;
    aceId?: string;
    propertyId?: string;
  }): Promise<readonly OperationalRecord[]>;
  latestVisit(
    propertyId: string,
    municipalityId: string,
  ): Promise<OperationalRecord | null>;
  createOccurrence(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): Promise<OperationalRecord | null>;
  occurrences(
    visitId: string | undefined,
    municipalityId: string,
  ): Promise<readonly OperationalRecord[]>;
  createAttachment(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): Promise<OperationalRecord | null>;
  attachments(
    visitId: string,
    municipalityId: string,
  ): Promise<readonly OperationalRecord[]>;
  createReturn(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
  ): Promise<OperationalRecord>;
  returns(filters: {
    municipalityId: string;
    aceId?: string;
    propertyId?: string;
    cicloId?: string;
  }): Promise<readonly OperationalRecord[]>;
  upsertAssignment(
    payload: Record<string, unknown>,
    municipalityId: string,
  ): Promise<OperationalRecord>;
  assignments(
    aceId: string | undefined,
    municipalityId: string,
  ): Promise<readonly OperationalRecord[]>;
}
