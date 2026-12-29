import type {
  OperationalReportRepository,
  OperationalReportSnapshot,
} from "../../modules/gestao/application/operational-report-repository";
import type { PropertyRepository } from "../../modules/territorios/application/property-repository";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
} from "../prisma/prisma-client";
import { prismaFindMany } from "../prisma/prisma-operations";
import { PrismaPersistenceError } from "../prisma/prisma-errors";

type Row = Record<string, unknown>;

function publicCycleMatchesStoredCycle(
  publicCycleId: string,
  storedCycle: Row,
): boolean {
  if (publicCycleId === String(storedCycle.id)) return true;
  const parts = publicCycleId.match(/(?:ciclo[-:])?(\d{4})[-:]([1-6])$/i);
  if (!parts || !(storedCycle.periodo_inicio instanceof Date)) return false;
  const year = Number(parts[1]);
  const cycleNumber = Number(parts[2]);
  const month = (cycleNumber - 1) * 2 + 1;
  return (
    storedCycle.periodo_inicio.getUTCFullYear() === year &&
    storedCycle.periodo_inicio.getUTCMonth() + 1 === month
  );
}

function mapVisit(
  row: Row,
  municipalityId: string,
  userIdByLink: Map<string, string>,
) {
  const actorId = userIdByLink.get(String(row.autor_id));
  if (!actorId)
    throw new PrismaPersistenceError(
      "Uma visita referencia um vínculo de usuário inexistente.",
      "PERSISTENCE_FK_CONFLICT",
      409,
    );
  if (
    typeof row.id !== "string" ||
    typeof row.imovel_id !== "string" ||
    typeof row.ciclo_id !== "string" ||
    !(row.data_ultima_tentativa instanceof Date) ||
    !Number.isFinite(row.data_ultima_tentativa.getTime()) ||
    typeof row.acesso !== "string"
  )
    throw new PrismaPersistenceError(
      "Uma visita possui campos operacionais obrigatórios inválidos.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  if (
    (row.lancada_em !== null &&
      typeof row.lancada_em !== "undefined" &&
      (!(row.lancada_em instanceof Date) ||
        !Number.isFinite(row.lancada_em.getTime()))) ||
    (row.desfecho !== null &&
      typeof row.desfecho !== "undefined" &&
      typeof row.desfecho !== "string")
  )
    throw new PrismaPersistenceError(
      "Uma visita possui metadados operacionais inválidos.",
      "PERSISTENCE_CHECK_CONFLICT",
      409,
    );
  return {
    id: row.id,
    imovelId: row.imovel_id,
    municipalityId,
    aceId: actorId,
    cicloId: row.ciclo_id,
    dataAtividade: row.data_ultima_tentativa.toISOString().slice(0, 10),
    acesso: row.acesso,
    ...(row.lancada_em instanceof Date &&
    Number.isFinite(row.lancada_em.getTime())
      ? { createdAt: row.lancada_em.toISOString() }
      : {}),
    ...(typeof row.desfecho === "string" ? { situacao: row.desfecho } : {}),
  };
}

/** Lê registros operacionais no PostgreSQL; não monta nem grava documentos. */
export class PrismaOperationalReportRepository
  implements OperationalReportRepository
{
  constructor(private readonly properties: PropertyRepository) {}

  async snapshot({
    municipalityId,
    cycleId,
  }: {
    municipalityId: string;
    cycleId?: string;
  }): Promise<OperationalReportSnapshot> {
    if (cycleId !== undefined && !cycleId.trim())
      throw new PrismaPersistenceError(
        "O identificador do ciclo não pode ser vazio.",
        "PERSISTENCE_CHECK_CONFLICT",
        400,
      );
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const properties = await this.properties.list({ municipalityId });
      const propertyIds = new Set(properties.map((property) => property.id));
      const [cycles, storedVisits, storedReturns, userLinks] =
        await Promise.all([
          prismaFindMany(client, "ciclo", {
            where: { prefeitura_id: prefeituraId },
          }),
          prismaFindMany(client, "visita", {
            where: { prefeitura_id: prefeituraId },
          }),
          prismaFindMany(client, "pendencia_campo", {
            where: { prefeitura_id: prefeituraId },
          }),
          prismaFindMany(client, "vinculo_usuario", {
            where: { prefeitura_id: prefeituraId },
          }),
        ]);
      const selectedCycle = cycleId
        ? cycles.find((cycle) => publicCycleMatchesStoredCycle(cycleId, cycle))
        : undefined;
      if (cycleId && !selectedCycle)
        throw new PrismaPersistenceError(
          "O ciclo solicitado não existe nesta prefeitura.",
          "PERSISTENCE_NOT_FOUND",
          404,
        );
      if (selectedCycle && typeof selectedCycle.id !== "string")
        throw new PrismaPersistenceError(
          "O ciclo selecionado possui identificador inválido.",
          "PERSISTENCE_CHECK_CONFLICT",
          409,
        );
      const selectedCycleId = cycleId ? selectedCycle?.id : undefined;
      const visitsById = new Map(
        storedVisits.map((visit) => [String(visit.id), visit]),
      );
      const userIdByLink = new Map(
        userLinks.map((link) => [String(link.id), String(link.usuario_id)]),
      );
      const visits = storedVisits
        .filter(
          (visit) =>
            !cycleId || (selectedCycleId && visit.ciclo_id === selectedCycleId),
        )
        .map((visit) => {
          if (!propertyIds.has(String(visit.imovel_id)))
            throw new PrismaPersistenceError(
              "Uma visita referencia um imóvel inexistente nesta prefeitura.",
              "PERSISTENCE_FK_CONFLICT",
              409,
            );
          return mapVisit(visit, municipalityId, userIdByLink);
        });
      const returns = storedReturns.map((pending) => {
        const origin = visitsById.get(String(pending.visita_origem_id));
        if (!origin)
          throw new PrismaPersistenceError(
            "Uma devolução referencia uma visita inexistente.",
            "PERSISTENCE_FK_CONFLICT",
            409,
          );
        if (cycleId && origin.ciclo_id !== selectedCycleId) return null;
        if (!propertyIds.has(String(origin.imovel_id)))
          throw new PrismaPersistenceError(
            "A visita de origem da devolução referencia um imóvel inexistente.",
            "PERSISTENCE_FK_CONFLICT",
            409,
          );
        const actorId = userIdByLink.get(String(origin.autor_id));
        if (!actorId)
          throw new PrismaPersistenceError(
            "A visita de origem da devolução referencia um vínculo inexistente.",
            "PERSISTENCE_FK_CONFLICT",
            409,
          );
        if (
          typeof pending.id !== "string" ||
          (pending.estado !== null && typeof pending.estado !== "string") ||
          (pending.motivo !== null && typeof pending.motivo !== "string") ||
          (pending.prazo !== null &&
            typeof pending.prazo !== "undefined" &&
            (!(pending.prazo instanceof Date) ||
              !Number.isFinite(pending.prazo.getTime()))) ||
          typeof origin.ciclo_id !== "string"
        )
          throw new PrismaPersistenceError(
            "Uma devolução possui campos obrigatórios inválidos.",
            "PERSISTENCE_CHECK_CONFLICT",
            409,
          );
        return {
          id: pending.id,
          imovelId: origin.imovel_id,
          municipalityId,
          aceId: actorId,
          cicloId: origin.ciclo_id,
          ...(typeof pending.motivo === "string"
            ? { motivo: pending.motivo }
            : {}),
          ...(typeof pending.estado === "string"
            ? { status: pending.estado }
            : {}),
          ...(pending.prazo instanceof Date &&
          Number.isFinite(pending.prazo.getTime())
            ? { dataPrevista: pending.prazo.toISOString().slice(0, 10) }
            : {}),
        };
      });

      return {
        properties: properties.filter((property) =>
          propertyIds.has(property.id),
        ),
        visits: visits as OperationalReportSnapshot["visits"],
        returns: returns.filter(
          (entry) => entry !== null,
        ) as OperationalReportSnapshot["returns"],
      };
    });
  }
}
