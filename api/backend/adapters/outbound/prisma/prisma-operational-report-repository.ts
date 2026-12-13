import type {
  OperationalReportRepository,
  OperationalReportSnapshot,
} from "../../../application/ports/outbound/operational-report-repository";
import type { PropertyRepository } from "../../../application/ports/outbound/property-repository";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
  type PrismaExecutor,
} from "../../../../database/prisma/prisma-client";

type Row = Record<string, unknown>;
type Delegate = {
  findMany(args: Record<string, unknown>): Promise<Row[]>;
};

function model(client: PrismaExecutor, name: string): Delegate {
  const delegateName = name.replace(/_([a-z])/g, (_match, letter: string) =>
    letter.toUpperCase(),
  );
  return (client as unknown as Record<string, Delegate>)[delegateName]!;
}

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
  return {
    ...row,
    id: String(row.id),
    imovelId: String(row.imovel_id),
    municipalityId,
    aceId: userIdByLink.get(String(row.autor_id)) ?? String(row.autor_id),
    cicloId: String(row.ciclo_id),
    dataAtividade:
      row.data_ultima_tentativa instanceof Date
        ? row.data_ultima_tentativa.toISOString().slice(0, 10)
        : undefined,
    acesso: row.acesso,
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
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    const properties = await this.properties.list({ municipalityId });
    const propertyIds = new Set(properties.map((property) => property.id));

    return withPrismaTenant(municipalityId, async (client) => {
      const [cycles, storedVisits, storedReturns, userLinks] =
        await Promise.all([
          model(client, "ciclo").findMany({
            where: { prefeitura_id: prefeituraId },
          }),
          model(client, "visita").findMany({
            where: { prefeitura_id: prefeituraId },
          }),
          model(client, "pendencia_campo").findMany({
            where: { prefeitura_id: prefeituraId },
          }),
          model(client, "vinculo_usuario").findMany({
            where: { prefeitura_id: prefeituraId },
          }),
        ]);
      const selectedCycle = cycleId
        ? cycles.find((cycle) => publicCycleMatchesStoredCycle(cycleId, cycle))
        : undefined;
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
            propertyIds.has(String(visit.imovel_id)) &&
            (!cycleId ||
              (selectedCycleId && visit.ciclo_id === selectedCycleId)),
        )
        .map((visit) => mapVisit(visit, municipalityId, userIdByLink));
      const returns = storedReturns.flatMap((pending) => {
        const origin = visitsById.get(String(pending.visita_origem_id));
        if (!origin || !propertyIds.has(String(origin.imovel_id))) return [];
        if (
          cycleId &&
          (!selectedCycleId || origin.ciclo_id !== selectedCycleId)
        )
          return [];
        return [
          {
            ...pending,
            id: String(pending.id),
            imovelId: String(origin.imovel_id),
            municipalityId,
            aceId:
              userIdByLink.get(String(origin.autor_id)) ??
              String(origin.autor_id),
            cicloId: String(origin.ciclo_id),
          },
        ];
      });

      return {
        properties: properties.filter((property) =>
          propertyIds.has(property.id),
        ),
        visits: visits as OperationalReportSnapshot["visits"],
        returns: returns as OperationalReportSnapshot["returns"],
      };
    });
  }
}
