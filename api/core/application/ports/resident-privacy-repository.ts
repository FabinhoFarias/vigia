import type {
  EncryptedResidentRecord,
  MunicipalResidentPrivacyConfiguration,
} from "../../domain/privacy/resident-privacy-policy";

export interface ResidentPrivacyRepository {
  configuration(
    municipalityId: string,
  ): Promise<MunicipalResidentPrivacyConfiguration | null>;
  residents(
    propertyId: string,
    municipalityId: string,
  ): Promise<EncryptedResidentRecord[]>;
  updateConfiguration(
    municipalityId: string,
    configuration: MunicipalResidentPrivacyConfiguration,
    actorId?: string,
  ): Promise<MunicipalResidentPrivacyConfiguration | null>;
}
