import crypto from "node:crypto";
import type { ResidentPrivacyAuditPort } from "../../core/application/ports/resident-privacy-audit-port";
import type { ResidentPrivacyRepository } from "../../core/application/ports/resident-privacy-repository";
import type {
  EncryptedResidentRecord,
  MunicipalResidentPrivacyConfiguration,
  ResidentAccessAuditEvent,
  WorkWeekDay,
} from "../../core/domain/privacy/resident-privacy-policy";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
} from "../prisma/prisma-client";
import { prismaFindMany, prismaModel } from "../prisma/prisma-operations";

type Row = Record<string, unknown>;

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const validDays = new Set<WorkWeekDay>([
  "DOM",
  "SEG",
  "TER",
  "QUA",
  "QUI",
  "SEX",
  "SAB",
]);

function stringArray(value: unknown): string[] | null {
  return Array.isArray(value) && value.every((item) => typeof item === "string")
    ? value
    : null;
}

function policyConfiguration(
  row: Row | undefined,
  timezone: unknown,
): MunicipalResidentPrivacyConfiguration | null {
  if (
    !row ||
    typeof row.exibir_dados_morador_para_ace !== "boolean" ||
    typeof row.mascarar_cpf_para_ace !== "boolean" ||
    typeof row.horario_inicio !== "string" ||
    typeof row.horario_fim !== "string" ||
    typeof row.vigencia_ativa !== "boolean" ||
    typeof timezone !== "string"
  )
    return null;
  const days = stringArray(row.dias_permitidos);
  const exceptions = stringArray(row.excecoes_ace_ids);
  if (
    !days ||
    !days.every((day) => validDays.has(day as WorkWeekDay)) ||
    !exceptions
  )
    return null;
  return {
    exibirDadosMoradorParaAce: row.exibir_dados_morador_para_ace,
    mascararCpfParaAce: row.mascarar_cpf_para_ace,
    horarioInicio: row.horario_inicio,
    horarioFim: row.horario_fim,
    diasPermitidos: days as WorkWeekDay[],
    fusoHorario: timezone,
    vigenciaAtiva: row.vigencia_ativa,
    excecoesAceIds: exceptions,
  };
}

/** Prisma adapter for municipal resident policy, resident reads and audit. */
export class PrismaResidentPrivacyRepository
  implements ResidentPrivacyRepository, ResidentPrivacyAuditPort
{
  async configuration(municipalityId: string) {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const prefeitura = (
        await prismaFindMany(client, "prefeitura", {
          where: { id: prefeituraId },
          take: 1,
        })
      )[0];
      if (!prefeitura) return null;
      const policies = await prismaFindMany(client, "politica_visibilidade", {
        where: { prefeitura_id: prefeituraId, territorio_id: null },
      });
      const current = [...policies].sort((left, right) => {
        const leftStart =
          left.inicio instanceof Date ? left.inicio.getTime() : 0;
        const rightStart =
          right.inicio instanceof Date ? right.inicio.getTime() : 0;
        return rightStart - leftStart;
      })[0];
      return policyConfiguration(current, prefeitura.fuso_horario);
    });
  }

  async residents(propertyId: string, municipalityId: string) {
    if (!propertyId || !uuidPattern.test(propertyId)) return [];
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const property = (
        await prismaFindMany(client, "imovel", {
          where: { prefeitura_id: prefeituraId, id: propertyId },
          take: 1,
        })
      )[0];
      if (!property) return [];
      const residents = await prismaFindMany(client, "morador_responsavel", {
        where: { prefeitura_id: prefeituraId, imovel_id: propertyId },
      });
      return residents.flatMap((resident): EncryptedResidentRecord[] => {
        const status = resident.status_vinculo_aps;
        if (
          (status !== "CONFIRMADO" &&
            status !== "AMBIGUO" &&
            status !== "INDISPONIVEL") ||
          typeof resident.nome_ciphertext !== "string" ||
          typeof resident.cpf_ciphertext !== "string"
        )
          return [];
        return [
          {
            imovelId: propertyId,
            statusVinculoAps: status,
            nomeCompletoCifrado: resident.nome_ciphertext,
            cpfCifrado: resident.cpf_ciphertext,
          },
        ];
      });
    });
  }

  async updateConfiguration(
    municipalityId: string,
    configuration: MunicipalResidentPrivacyConfiguration,
    actorId?: string,
  ) {
    if (!actorId || !uuidPattern.test(actorId)) return null;
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const updated = await withPrismaTenant(municipalityId, async (client) => {
      const actorLink = (
        await prismaFindMany(client, "vinculo_usuario", {
          where: {
            prefeitura_id: prefeituraId,
            usuario_id: actorId,
            status: "ATIVO",
            vinculo_institucional: "ADMIN",
          },
          take: 1,
        })
      )[0];
      // A platform ADMIN authenticated through another institution has no
      // tenant-local VinculoUsuario. PolíticaVisibilidade requires a
      // tenant-scoped responsible link, so use an existing active local ADMIN
      // as the policy owner while the HTTP audit records the global actor.
      const policyOwnerLink =
        actorLink ??
        (
          await prismaFindMany(client, "vinculo_usuario", {
            where: {
              prefeitura_id: prefeituraId,
              status: "ATIVO",
              vinculo_institucional: "ADMIN",
            },
            take: 1,
          })
        )[0];
      if (!policyOwnerLink) return false;
      const allocation = (
        await prismaFindMany(client, "alocacao_usuario", {
          where: {
            prefeitura_id: prefeituraId,
            vinculo_usuario_id: policyOwnerLink.id,
            status: "ATIVO",
          },
          take: 1,
        })
      )[0];
      const unitId = allocation?.unidade_id;
      if (typeof unitId !== "string") return false;
      const existingPolicies = await prismaFindMany(
        client,
        "politica_visibilidade",
        { where: { prefeitura_id: prefeituraId, territorio_id: null } },
      );
      const existing = [...existingPolicies].sort((left, right) => {
        const leftStart =
          left.inicio instanceof Date ? left.inicio.getTime() : 0;
        const rightStart =
          right.inicio instanceof Date ? right.inicio.getTime() : 0;
        return rightStart - leftStart;
      })[0];
      const fields = {
        exibir_dados_morador_para_ace: configuration.exibirDadosMoradorParaAce,
        mascarar_cpf_para_ace: configuration.mascararCpfParaAce,
        horario_inicio: configuration.horarioInicio,
        horario_fim: configuration.horarioFim,
        dias_permitidos: [...configuration.diasPermitidos],
        vigencia_ativa: configuration.vigenciaAtiva,
        excecoes_ace_ids: [...configuration.excecoesAceIds],
      };
      if (existing) {
        await prismaModel(client, "politica_visibilidade").upsert({
          create: { ...existing, ...fields },
          update: fields,
          conflictOn: ["prefeitura_id", "id"],
        });
      } else {
        await prismaModel(client, "politica_visibilidade").create({
          id: crypto.randomUUID(),
          prefeitura_id: prefeituraId,
          unidade_responsavel_id: unitId,
          responsavel_id: policyOwnerLink.id,
          modo: "MUNICIPAL",
          versao: 1,
          inicio: new Date(),
          territorio_id: null,
          ...fields,
        });
      }
      const prefeitura = (
        await prismaFindMany(client, "prefeitura", {
          where: { id: prefeituraId },
          take: 1,
        })
      )[0];
      if (!prefeitura) return false;
      await prismaModel(client, "prefeitura").upsert({
        create: { ...prefeitura, fuso_horario: configuration.fusoHorario },
        update: { fuso_horario: configuration.fusoHorario },
        conflictOn: ["id"],
      });
      return true;
    });
    return updated ? this.configuration(municipalityId) : null;
  }

  async record(event: ResidentAccessAuditEvent) {
    const prefeituraId = resolveDatabasePrefeituraId(event.municipalityId);
    await withPrismaTenant(event.municipalityId, async (client) => {
      const actorLink = uuidPattern.test(event.actorId)
        ? (
            await prismaFindMany(client, "vinculo_usuario", {
              where: {
                prefeitura_id: prefeituraId,
                usuario_id: event.actorId,
              },
              take: 1,
            })
          )[0]
        : undefined;
      const property = uuidPattern.test(event.propertyId)
        ? (
            await prismaFindMany(client, "imovel", {
              where: { prefeitura_id: prefeituraId, id: event.propertyId },
              take: 1,
            })
          )[0]
        : undefined;
      await prismaModel(client, "auditoria_privacidade").create({
        id: crypto.randomUUID(),
        prefeitura_id: prefeituraId,
        actor_id: actorLink?.id ?? null,
        imovel_id: property?.id ?? null,
        action: event.purpose,
        outcome: event.outcome,
        reason_code: event.reason ?? null,
        request_id: null,
        occurred_at: new Date(event.occurredAt),
        metadata: { role: event.role },
      });
    });
  }
}
