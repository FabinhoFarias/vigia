import type {
  AceAssignmentRecord,
  CreateVisitAttachmentInput,
  CreateVisitInput,
  CreateVisitOccurrenceInput,
  CreateVisitResult,
  CreateVisitReturnInput,
  FieldVisitRecord,
  FieldVisitReturnRecord,
  VisitAttachmentRecord,
  VisitOccurrenceRecord,
  UpsertAssignmentInput,
} from "./contracts";

/** Porta de operações do ACE; toda leitura e escrita é escopada por prefeitura. */
export interface AceOperationsRepository {
  createVisit(
    payload: CreateVisitInput,
    userId: string,
    municipalityId: string,
    operationUuid: string,
  ): Promise<CreateVisitResult>;
  visit(id: string, municipalityId: string): Promise<FieldVisitRecord | null>;
  visits(filters: {
    municipalityId: string;
    aceId?: string;
    propertyId?: string;
  }): Promise<readonly FieldVisitRecord[]>;
  latestVisit(
    propertyId: string,
    municipalityId: string,
  ): Promise<FieldVisitRecord | null>;
  createOccurrence(
    visitId: string,
    payload: CreateVisitOccurrenceInput,
    municipalityId: string,
  ): Promise<VisitOccurrenceRecord | null>;
  occurrences(
    visitId: string | undefined,
    municipalityId: string,
  ): Promise<readonly VisitOccurrenceRecord[]>;
  createAttachment(
    visitId: string,
    payload: CreateVisitAttachmentInput,
    municipalityId: string,
  ): Promise<VisitAttachmentRecord | null>;
  attachments(
    visitId: string,
    municipalityId: string,
  ): Promise<readonly VisitAttachmentRecord[]>;
  createReturn(
    payload: CreateVisitReturnInput,
    userId: string,
    municipalityId: string,
  ): Promise<FieldVisitReturnRecord>;
  returns(filters: {
    municipalityId: string;
    aceId?: string;
    propertyId?: string;
    cicloId?: string;
  }): Promise<readonly FieldVisitReturnRecord[]>;
  upsertAssignment(
    payload: UpsertAssignmentInput,
    municipalityId: string,
  ): Promise<AceAssignmentRecord>;
  assignments(
    aceId: string | undefined,
    municipalityId: string,
  ): Promise<readonly AceAssignmentRecord[]>;
}
