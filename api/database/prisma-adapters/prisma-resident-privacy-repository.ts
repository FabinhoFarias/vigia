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
import { PrismaPersistenceError } from "../prisma/prisma-errors";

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

function policyStart(row: Row): number {
  if (!(row.inicio instanceof Date) || !Number.isFinite(row.inicio.getTime()))
    throw new PrismaPersistenceError(
      "Uma política de privacidade possui início de vigência inválido.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  return row.inicio.getTime();
}

function policyConfiguration(
  row: Row | undefined,
  timezone: unknown,
): MunicipalResidentPrivacyConfiguration | null {
  if (!row) return null;
  if (
    typeof row.exibir_dados_morador_para_ace !== "boolean" ||
    typeof row.mascarar_cpf_para_ace !== "boolean" ||
    typeof row.horario_inicio !== "string" ||
    typeof row.horario_fim !== "string" ||
    typeof row.vigencia_ativa !== "boolean" ||
    typeof timezone !== "string" ||
    !timezone.trim()
  )
    throw new PrismaPersistenceError(
      "A política municipal de privacidade está incompleta.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  const days = stringArray(row.dias_permitidos);
  const exceptions = stringArray(row.excecoes_ace_ids);
  if (
    !days ||
    !days.every((day) => validDays.has(day as WorkWeekDay)) ||
    !exceptions
  )
    throw new PrismaPersistenceError(
      "A política municipal possui dias ou exceções inválidos.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  if (
    !/^\d{2}:\d{2}$/.test(row.horario_inicio) ||
    !/^\d{2}:\d{2}$/.test(row.horario_fim) ||
    !Number.isFinite(Date.parse(`2000-01-01T${row.horario_inicio}:00Z`)) ||
    !Number.isFinite(Date.parse(`2000-01-01T${row.horario_fim}:00Z`))
  )
    throw new PrismaPersistenceError(
      "Os horários persistidos na política municipal são inválidos.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    throw new PrismaPersistenceError(
      "O fuso horário persistido na política municipal é inválido.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  }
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
      const current = [...policies].sort(
        (left, right) => policyStart(right) - policyStart(left),
      )[0];
      return policyConfiguration(current, prefeitura.fuso_horario);
    });
  }

  async residents(propertyId: string, municipalityId: string) {
    if (!propertyId || !uuidPattern.test(propertyId))
      throw new PrismaPersistenceError(
        "O identificador do imóvel é inválido.",
        "PERSISTENCE_CHECK_CONFLICT",
        400,
      );
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const property = (
        await prismaFindMany(client, "imovel", {
          where: { prefeitura_id: prefeituraId, id: propertyId },
          take: 1,
        })
      )[0];
      if (!property)
        throw new PrismaPersistenceError(
          "O imóvel solicitado não existe nesta prefeitura.",
          "PERSISTENCE_NOT_FOUND",
          404,
        );
      const residents = await prismaFindMany(client, "morador_responsavel", {
        where: { prefeitura_id: prefeituraId, imovel_id: propertyId },
      });
      return residents.map((resident): EncryptedResidentRecord => {
        const status = resident.status_vinculo_aps;
        if (
          (status !== "CONFIRMADO" &&
            status !== "AMBIGUO" &&
            status !== "INDISPONIVEL") ||
          typeof resident.nome_ciphertext !== "string" ||
          typeof resident.cpf_ciphertext !== "string"
        )
          throw new PrismaPersistenceError(
            "Um responsável do imóvel possui vínculo ou dados cifrados inválidos.",
            "PERSISTENCE_CHECK_CONFLICT",
            409,
          );
        return {
          imovelId: propertyId,
          statusVinculoAps: status,
          nomeCompletoCifrado: resident.nome_ciphertext,
          cpfCifrado: resident.cpf_ciphertext,
        };
      });
    });
  }

  async updateConfiguration(
    municipalityId: string,
    configuration: MunicipalResidentPrivacyConfiguration,
    actorId?: string,
  ) {
    if (!actorId || !uuidPattern.test(actorId))
      throw new PrismaPersistenceError(
        "O identificador do administrador é obrigatório e deve ser válido.",
        "PERSISTENCE_CHECK_CONFLICT",
        400,
      );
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
      const platformAdmin = !actorLink
        ? (
            await prismaFindMany(client, "usuario", {
              where: { id: actorId, is_platform_admin: true, ativo: true },
              take: 1,
            })
          )[0]
        : undefined;
      if (!actorLink && !platformAdmin)
        throw new PrismaPersistenceError(
          "O administrador não possui vínculo ativo nesta prefeitura.",
          "PERSISTENCE_TENANT_MISMATCH",
          409,
        );
      const allocation = actorLink
        ? (
            await prismaFindMany(client, "alocacao_usuario", {
              where: {
                prefeitura_id: prefeituraId,
                vinculo_usuario_id: actorLink.id,
                status: "ATIVO",
              },
              take: 1,
            })
          )[0]
        : undefined;
      const existingPolicies = await prismaFindMany(
        client,
        "politica_visibilidade",
        { where: { prefeitura_id: prefeituraId, territorio_id: null } },
      );
      const existing = [...existingPolicies].sort(
        (left, right) => policyStart(right) - policyStart(left),
      )[0];
      const activeUnit =
        platformAdmin && !existing
          ? (
              await prismaFindMany(client, "unidade_organizacional", {
                where: { prefeitura_id: prefeituraId, status: "ATIVO" },
                take: 1,
              })
            )[0]
          : undefined;
      const unitId =
        existing?.unidade_responsavel_id ??
        allocation?.unidade_id ??
        activeUnit?.id;
      if (typeof unitId !== "string" || !uuidPattern.test(unitId))
        throw new PrismaPersistenceError(
          "A prefeitura precisa ter uma unidade ativa para registrar a política de privacidade.",
          "PERSISTENCE_FK_CONFLICT",
          409,
        );
      const fields = {
        unidade_responsavel_id: unitId,
        responsavel_id: actorLink?.id ?? null,
        responsavel_usuario_id: platformAdmin ? actorId : null,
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
      if (!prefeitura)
        throw new PrismaPersistenceError(
          "A prefeitura da política não foi encontrada.",
          "PERSISTENCE_NOT_FOUND",
          404,
        );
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
    if (
      !uuidPattern.test(event.actorId) ||
      !uuidPattern.test(event.propertyId) ||
      !event.municipalityId.trim() ||
      !event.purpose.trim() ||
      !event.role.trim()
    )
      throw new PrismaPersistenceError(
        "O evento de auditoria de privacidade possui identificadores inválidos.",
        "PERSISTENCE_CHECK_CONFLICT",
        400,
      );
    const occurredAt = new Date(event.occurredAt);
    if (!Number.isFinite(occurredAt.getTime()))
      throw new PrismaPersistenceError(
        "A data do evento de auditoria de privacidade é inválida.",
        "PERSISTENCE_CHECK_CONFLICT",
        400,
      );
    const prefeituraId = resolveDatabasePrefeituraId(event.municipalityId);
    await withPrismaTenant(event.municipalityId, async (client) => {
      const actorLink = (
        await prismaFindMany(client, "vinculo_usuario", {
          where: {
            prefeitura_id: prefeituraId,
            usuario_id: event.actorId,
          },
          take: 1,
        })
      )[0];
      const actor = (
        await prismaFindMany(client, "usuario", {
          where: { id: event.actorId },
          take: 1,
        })
      )[0];
      if (!actor)
        throw new PrismaPersistenceError(
          "O ator do evento de privacidade não existe.",
          "PERSISTENCE_FK_CONFLICT",
          409,
        );
      if (!actorLink && actor.is_platform_admin !== true)
        throw new PrismaPersistenceError(
          "O ator do evento não possui vínculo com a prefeitura autenticada.",
          "PERSISTENCE_TENANT_MISMATCH",
          409,
        );
      const property = (
        await prismaFindMany(client, "imovel", {
          where: { prefeitura_id: prefeituraId, id: event.propertyId },
          take: 1,
        })
      )[0];
      if (!property)
        throw new PrismaPersistenceError(
          "O imóvel do evento de privacidade não existe nesta prefeitura.",
          "PERSISTENCE_NOT_FOUND",
          404,
        );
      await prismaModel(client, "auditoria_privacidade").create({
        id: crypto.randomUUID(),
        prefeitura_id: prefeituraId,
        actor_id: actorLink?.id ?? null,
        imovel_id: property.id,
        action: event.purpose,
        outcome: event.outcome,
        reason_code: event.reason ?? null,
        request_id: null,
        occurred_at: occurredAt,
        metadata: {
          role: event.role,
          ...(actorLink ? {} : { actorPlatformAdminId: event.actorId }),
        },
      });
    });
  }
}
