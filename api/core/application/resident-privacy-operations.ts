import type { ResidentPrivacyRepository } from "./ports/resident-privacy-repository";
import {
  AccessOutsideWorkHoursError,
  isWithinWorkSchedule,
  resolveResidentPresentation,
  type MunicipalResidentPrivacyConfiguration,
} from "../domain/privacy/resident-privacy-policy";

export class ResidentPrivacyOperations {
  constructor(
    private readonly repository: ResidentPrivacyRepository,
    private readonly decrypt: (ciphertext: string, tenantId: string) => string,
  ) {}

  configuration(municipalityId: string) {
    return this.repository.configuration(municipalityId);
  }

  updateConfiguration(
    municipalityId: string,
    configuration: MunicipalResidentPrivacyConfiguration,
  ) {
    return this.repository.updateConfiguration(municipalityId, configuration);
  }

  async presentForProperty(input: {
    propertyId: string;
    municipalityId: string;
    actorId: string;
    role: string;
    canViewResidentData: boolean;
    nowDate: Date;
  }) {
    const configuration = await this.repository.configuration(
      input.municipalityId,
    );
    if (!configuration)
      return {
        statusVinculoAps: "INDISPONIVEL" as const,
        visivel: false as const,
        motivoOcultacao: "POLITICA_MUNICIPAL" as const,
      };
    const isAuthorizedAce =
      input.role === "AGENTE_CAMPO" && input.canViewResidentData;
    if (
      isAuthorizedAce &&
      configuration.exibirDadosMoradorParaAce &&
      !isWithinWorkSchedule(configuration, input.nowDate, input.actorId)
    )
      throw new AccessOutsideWorkHoursError();

    const resident = await this.repository.resident(
      input.propertyId,
      input.municipalityId,
    );
    return resolveResidentPresentation(
      resident,
      configuration,
      configuration,
      {
        actorId: input.actorId,
        role: input.role,
        municipalityId: input.municipalityId,
        propertyId: input.propertyId,
        canViewResidentData: input.canViewResidentData,
      },
      input.nowDate,
      this.decrypt,
      (event) => this.repository.recordAccess(event),
    );
  }
}
