import type {
  EncryptedResidentRecord,
  MunicipalResidentPrivacyConfiguration,
  ResidentAccessAuditEvent,
} from "../../domain/privacy/resident-privacy-policy";

export interface ResidentPrivacyRepository {
  configuration(
    municipalityId: string,
  ): Promise<MunicipalResidentPrivacyConfiguration | null>;
  resident(
    propertyId: string,
    municipalityId: string,
  ): Promise<EncryptedResidentRecord | null>;
  updateConfiguration(
    municipalityId: string,
    configuration: MunicipalResidentPrivacyConfiguration,
  ): Promise<MunicipalResidentPrivacyConfiguration | null>;
  recordAccess(event: ResidentAccessAuditEvent): Promise<void>;
}
