import type { OperationalRecord } from "../../../domain/shared/operational-record";

/** Porta para persistência das operações executadas pelo ACE. */
export interface AceOperationsRepository {
  createVisit(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
    operationUuid: string,
  ): {
    outcome: "created" | "replayed" | "conflict";
    record: OperationalRecord;
  };
  visit(id: string, municipalityId: string): OperationalRecord | null;
  visitsByProperty(
    propertyId: string,
    municipalityId: string,
  ): OperationalRecord[];
  visitsByAce(aceId: string, municipalityId: string): OperationalRecord[];
  visits(filters: {
    aceId?: string;
    propertyId?: string;
    municipalityId: string;
  }): OperationalRecord[];
  latestVisit(
    propertyId: string,
    municipalityId: string,
  ): OperationalRecord | null;
  createOccurrence(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): OperationalRecord | null;
  occurrences(
    visitId: string | undefined,
    municipalityId: string,
  ): OperationalRecord[];
  createAttachment(
    visitId: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): OperationalRecord | null;
  attachments(visitId: string, municipalityId: string): OperationalRecord[];
  createReturn(
    payload: Record<string, unknown>,
    userId: string,
    municipalityId: string,
  ): OperationalRecord;
  returns(filters: {
    aceId?: string;
    propertyId?: string;
    cicloId?: string;
    municipalityId: string;
  }): OperationalRecord[];
  upsertAssignment(
    payload: Record<string, unknown>,
    municipalityId: string,
  ): OperationalRecord | Promise<OperationalRecord>;
  assignments(
    aceId: string | undefined,
    municipalityId: string,
  ): OperationalRecord[];
  synchronize(
    operationUuid: string,
    payload: Record<string, unknown>,
    municipalityId: string,
  ): {
    outcome: "created" | "replayed" | "conflict";
    record: OperationalRecord;
  };
  synchronization(
    operationUuid: string,
    municipalityId: string,
  ): OperationalRecord | null;
  synchronizations(municipalityId: string): OperationalRecord[];
}
