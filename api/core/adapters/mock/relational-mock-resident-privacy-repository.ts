import crypto from "node:crypto";
import type { InMemoryMockDatabase } from "../../../database/mock/create-mock-database";
import { PersistenceConstraintError } from "../../../database/mock/relational-memory-database";
import type { ResidentPrivacyRepository } from "../../application/ports/resident-privacy-repository";
import type { ResidentPrivacyAuditPort } from "../../application/ports/resident-privacy-audit-port";
import type {
  EncryptedResidentRecord,
  MunicipalResidentPrivacyConfiguration,
  ResidentAccessAuditEvent,
  WorkWeekDay,
} from "../../domain/privacy/resident-privacy-policy";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };

/** Adaptador de privacidade sobre as tabelas relacionais mockadas. */
export class RelationalMockResidentPrivacyRepository
  implements ResidentPrivacyRepository, ResidentPrivacyAuditPort
{
  constructor(private readonly database: InMemoryMockDatabase) {}

  async configuration(
    municipalityId: string,
  ): Promise<MunicipalResidentPrivacyConfiguration | null> {
    const row = this.database.relational.findById<Row>(
      "prefeitura",
      municipalityId,
      municipalityId,
    );
    if (!row) return null;
    if (
      typeof row.exibirDadosMoradorParaAce !== "boolean" ||
      typeof row.mascararCpfParaAce !== "boolean" ||
      typeof row.horarioInicio !== "string" ||
      typeof row.horarioFim !== "string" ||
      !Array.isArray(row.diasPermitidos) ||
      typeof row.fusoHorario !== "string" ||
      typeof row.vigenciaAtiva !== "boolean" ||
      !Array.isArray(row.excecoesAceIds)
    )
      return null;
    return {
      exibirDadosMoradorParaAce: row.exibirDadosMoradorParaAce,
      mascararCpfParaAce: row.mascararCpfParaAce,
      horarioInicio: row.horarioInicio,
      horarioFim: row.horarioFim,
      diasPermitidos: row.diasPermitidos as WorkWeekDay[],
      fusoHorario: row.fusoHorario,
      vigenciaAtiva: row.vigenciaAtiva,
      excecoesAceIds: row.excecoesAceIds.map(String),
    };
  }

  async residents(
    propertyId: string,
    municipalityId: string,
  ): Promise<EncryptedResidentRecord[]> {
    if (typeof propertyId !== "string" || !propertyId.trim())
      throw new PersistenceConstraintError(
        "A consulta de moradores exige o identificador do imóvel.",
        "PERSISTENCE_CHECK_CONFLICT",
        400,
      );
    const property = this.database.relational.findById<Row>(
      "imovel",
      propertyId,
      municipalityId,
    );
    if (!property)
      throw new PersistenceConstraintError(
        "O imóvel não foi encontrado nesta prefeitura.",
        "PERSISTENCE_NOT_FOUND",
        404,
      );
    const rows = this.database.relational.findMany<Row>(
      "morador_responsavel",
      municipalityId,
      { imovel_id: propertyId },
    );
    return rows.map((row) => {
      const status = row.status_vinculo_aps;
      if (
        status !== "CONFIRMADO" &&
        status !== "AMBIGUO" &&
        status !== "INDISPONIVEL"
      )
        throw new PersistenceConstraintError(
          "O vínculo APS do responsável contém um estado inválido.",
          "PERSISTENCE_CHECK_CONFLICT",
          409,
        );
      if (
        typeof row.nome_completo_cifrado !== "string" ||
        !row.nome_completo_cifrado ||
        typeof row.cpf_cifrado !== "string" ||
        !row.cpf_cifrado
      )
        throw new PersistenceConstraintError(
          "O registro de responsável não contém os campos cifrados obrigatórios.",
          "PERSISTENCE_CHECK_CONFLICT",
          409,
        );
      return {
        imovelId: propertyId,
        statusVinculoAps: status,
        nomeCompletoCifrado: row.nome_completo_cifrado,
        cpfCifrado: row.cpf_cifrado,
      };
    });
  }

  async updateConfiguration(
    municipalityId: string,
    configuration: MunicipalResidentPrivacyConfiguration,
  ): Promise<MunicipalResidentPrivacyConfiguration | null> {
    this.database.relational.update(
      "prefeitura",
      municipalityId,
      municipalityId,
      configuration as unknown as Record<string, unknown>,
    );
    return (await this.configuration(municipalityId)) ?? null;
  }

  async record(event: ResidentAccessAuditEvent): Promise<void> {
    this.database.relational.insert(
      "auditoria_privacidade",
      event.municipalityId,
      {
        id: `auditoria-privacidade:${crypto.randomUUID()}`,
        prefeitura_id: event.municipalityId,
        ator_id: `vinculo:${event.actorId}`,
        perfil: event.role,
        imovel_id: event.propertyId,
        finalidade: event.purpose,
        resultado: event.outcome,
        motivo: event.reason,
        ocorrido_em: event.occurredAt,
        evento: "CONSULTA_DADOS_MORADOR",
      },
    );
  }
}
