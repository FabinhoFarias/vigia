import type {
  EncryptedResidentRecord,
  MunicipalResidentPrivacyConfiguration,
  ResidentAccessAuditEvent,
} from "../../domain/privacy/resident-privacy-policy";

export interface ResidentPrivacyRepository {
  configuration(
    municipalityId: string,
  ): MunicipalResidentPrivacyConfiguration | null;
  resident(
    propertyId: string,
    municipalityId: string,
  ): EncryptedResidentRecord | null;
  updateConfiguration(
    municipalityId: string,
    configuration: MunicipalResidentPrivacyConfiguration,
  ): MunicipalResidentPrivacyConfiguration | null;
  recordAccess(event: ResidentAccessAuditEvent): void;
}
