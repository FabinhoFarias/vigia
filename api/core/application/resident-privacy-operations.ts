import type { ResidentPrivacyRepository } from "./ports/resident-privacy-repository";
import type { ResidentPrivacyAuditPort } from "./ports/resident-privacy-audit-port";
import {
  isWithinConfiguredWorkSchedule,
  resolveResidentPresentation,
  type MunicipalResidentPrivacyConfiguration,
} from "../domain/privacy/resident-privacy-policy";

export class ResidentPrivacyOperations {
  constructor(
    private readonly repository: ResidentPrivacyRepository,
    private readonly decrypt: (ciphertext: string, tenantId: string) => string,
    private readonly audit: ResidentPrivacyAuditPort,
  ) {}

  configuration(municipalityId: string) {
    return this.repository.configuration(municipalityId);
  }

  updateConfiguration(
    municipalityId: string,
    configuration: MunicipalResidentPrivacyConfiguration,
    actorId?: string,
  ) {
    return this.repository.updateConfiguration(
      municipalityId,
      configuration,
      actorId,
    );
  }

  async presentForProperty(input: {
    propertyId: string;
    municipalityId: string;
    actorId: string;
    role: string;
    canViewResidentData: boolean;
    nowDate: Date;
  }) {
    const fetchedAt = Number.isNaN(input.nowDate.getTime())
      ? new Date().toISOString()
      : input.nowDate.toISOString();
    const sourceUpdatedAt = new Date("2026-01-01T12:00:00.000Z").toISOString();
    const sourceMetadata = {
      fonteDadosMoradores: "Atenção Básica — demonstração mock",
      fonteAtualizadaEm: sourceUpdatedAt,
      consultadoEm: fetchedAt,
      dadosDemonstrativos: true,
      atualizacaoFonte: "SIMULADA" as const,
    };
    const auditAttempt = (outcome: "PERMITIDA" | "NEGADA", reason?: string) =>
      this.audit.record({
        actorId: input.actorId,
        role: input.role,
        municipalityId: input.municipalityId,
        propertyId: input.propertyId,
        occurredAt: fetchedAt,
        purpose: "CONSULTA_DADOS_MORADOR_ATENDIMENTO_CAMPO",
        outcome,
        ...(reason ? { reason } : {}),
      });
    const configuration = await this.repository.configuration(
      input.municipalityId,
    );
    const hiddenResident = {
      statusVinculoAps: "INDISPONIVEL" as const,
      visivel: false as const,
      motivoOcultacao: "POLITICA_MUNICIPAL" as const,
    };
    if (!configuration) {
      await auditAttempt("NEGADA", "CONFIGURACAO_INDISPONIVEL");
      return {
        ...sourceMetadata,
        statusConsultaMoradores: "ACESSO_NEGADO" as const,
        exibirDadosMoradorParaAce: false,
        mascararCpfParaAce: true,
        moradoresResponsaveis: [],
        moradorResponsavel: hiddenResident,
      };
    }
    const privacyPolicy = {
      exibirDadosMoradorParaAce: configuration.exibirDadosMoradorParaAce,
      mascararCpfParaAce: configuration.mascararCpfParaAce,
    };
    // A política municipal é a autorização principal: uma exceção de horário
    // nunca habilita dados pessoais quando esta opção estiver desativada.
    const isManager = input.role === "GESTOR" || input.role === "ADMIN";
    if (!configuration.exibirDadosMoradorParaAce && !isManager) {
      await auditAttempt("NEGADA", "POLITICA_MUNICIPAL");
      return {
        ...privacyPolicy,
        ...sourceMetadata,
        statusConsultaMoradores: "ACESSO_NEGADO" as const,
        moradoresResponsaveis: [],
        moradorResponsavel: hiddenResident,
      };
    }
    const isAuthorizedAce =
      input.role === "AGENTE_CAMPO" && input.canViewResidentData;
    if (!isManager && !isAuthorizedAce) {
      await auditAttempt("NEGADA", "PERMISSAO_INSUFICIENTE");
      return {
        ...privacyPolicy,
        ...sourceMetadata,
        statusConsultaMoradores: "ACESSO_NEGADO" as const,
        moradoresResponsaveis: [],
        moradorResponsavel: hiddenResident,
      };
    }
    if (
      !isManager &&
      !isWithinConfiguredWorkSchedule(configuration, input.nowDate)
    ) {
      await auditAttempt("NEGADA", "FORA_DO_EXPEDIENTE");
      return {
        ...privacyPolicy,
        ...sourceMetadata,
        statusConsultaMoradores: "FORA_DO_EXPEDIENTE" as const,
        codigoBloqueio: "ACCESS_OUTSIDE_WORK_HOURS" as const,
        motivoBloqueio:
          "A consulta está fora do expediente autorizado." as const,
        moradoresResponsaveis: [],
        moradorResponsavel: {
          ...hiddenResident,
          motivoOcultacao: "FORA_DO_EXPEDIENTE" as const,
        },
      };
    }

    const residents = await this.repository.residents(
      input.propertyId,
      input.municipalityId,
    );
    const presentations = await Promise.all(
      residents.map((resident) =>
        resolveResidentPresentation(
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
        ),
      ),
    );
    await auditAttempt("PERMITIDA");
    const visibleResidents = presentations.filter(
      (resident) => resident.visivel,
    );
    return {
      ...privacyPolicy,
      ...sourceMetadata,
      statusConsultaMoradores: residents.length
        ? ("DISPONIVEL" as const)
        : ("SEM_REGISTRO_MOCK" as const),
      moradoresResponsaveis: visibleResidents,
      // Campo singular preservado durante a transição dos consumidores da API.
      moradorResponsavel: visibleResidents[0] ?? hiddenResident,
    };
  }
}
