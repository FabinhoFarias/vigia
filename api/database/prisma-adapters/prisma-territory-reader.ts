import type { TerritoryReader } from "../../modules/territorios/application/territory-reader";
import type {
  Territory,
  TerritoryKind,
} from "../../modules/territorios/domain/territory";
import type { TerritoryRecord } from "../../modules/territorios/domain/operational-territory";
import type { MapBoundsRecord } from "../../modules/territorios/domain/map-bounds";
import type { MunicipalAgentLocationEvent } from "../../modules/territorios/domain/location-event";
import {
  resolveDatabasePrefeituraId,
  withPrismaTenant,
} from "../prisma/prisma-client";
import { prismaFindMany } from "../prisma/prisma-operations";
import { PrismaPersistenceError } from "../prisma/prisma-errors";

type Row = Record<string, unknown>;
function conflict(message: string): never {
  throw new PrismaPersistenceError(message, "PERSISTENCE_CHECK_CONFLICT", 409);
}
function text(row: Row, key: string, label: string): string {
  const value = row[key];
  if (typeof value !== "string" || !value.trim())
    return conflict(`O campo persistido ${label} está ausente ou inválido.`);
  return value;
}
function statusActive(row: Row): boolean {
  if (typeof row.status !== "string")
    return conflict(
      "O status persistido do território está ausente ou inválido.",
    );
  if (
    !["PENDENTE", "ATIVO", "SUSPENSO", "INATIVO", "ENCERRADO"].includes(
      row.status,
    )
  )
    return conflict("O status persistido do território é desconhecido.");
  return row.status === "ATIVO";
}
function boundsFrom(row: Row | undefined): MapBoundsRecord | null {
  if (!row) return null;
  const values = [row.min_lat, row.max_lat, row.min_lon, row.max_lon];
  const parsed = values.map((value) =>
    typeof value === "string" ? Number(value) : Number.NaN,
  );
  if (parsed.some((value) => !Number.isFinite(value)))
    return conflict("Os limites espaciais persistidos são inválidos.");
  const [minLat, maxLat, minLon, maxLon] = parsed as [
    number,
    number,
    number,
    number,
  ];
  return { minLat, maxLat, minLon, maxLon };
}

export class PrismaTerritoryReader implements TerritoryReader {
  async list(municipalityId: string): Promise<readonly Territory[]> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const [neighborhoods, blocks, units, versions] = await Promise.all([
        prismaFindMany(client, "bairro", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "quarteirao", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "unidade_territorial", {
          where: { prefeitura_id: prefeituraId },
        }),
        prismaFindMany(client, "versao_unidade_territorial", {
          where: { prefeitura_id: prefeituraId },
          orderBy: { versao: "desc" },
        }),
      ]);
      const latestVersion = new Map<string, Row>();
      for (const version of versions) {
        const territoryId = text(
          version,
          "territorio_id",
          "território da versão",
        );
        if (!latestVersion.has(territoryId))
          latestVersion.set(territoryId, version);
      }
      const records: Territory[] = [];
      for (const row of neighborhoods)
        records.push({
          id: text(row, "id", "id do bairro"),
          municipalityId,
          kind: "BAIRRO",
          code: text(row, "codigo", "código do bairro"),
          name: text(row, "nome", "nome do bairro"),
          active: statusActive(row),
        });
      for (const row of blocks) {
        if (!Number.isSafeInteger(row.codigo_numero))
          return conflict("O código do quarteirão persistido é inválido.");
        records.push({
          id: text(row, "id", "id do quarteirão"),
          municipalityId,
          kind: "QUARTEIRAO",
          code: String(row.codigo_numero),
          name: String(row.codigo_numero),
          active: statusActive(row),
        });
      }
      for (const unit of units) {
        const type = text(
          unit,
          "tipo",
          "tipo de unidade territorial",
        ).toLocaleUpperCase("pt-BR");
        if (type !== "SETOR") continue;
        const id = text(unit, "id", "id do setor");
        const version = latestVersion.get(id);
        if (!version)
          conflict("O setor não possui versão territorial persistida.");
        records.push({
          id,
          municipalityId,
          kind: "SETOR",
          code: text(unit, "codigo_local", "código do setor"),
          name: text(version!, "nome", "nome do setor"),
          active: true,
        });
      }
      return records;
    });
  }

  async get(
    municipalityId: string,
    territoryId: string,
  ): Promise<Territory | null> {
    const matches = (await this.list(municipalityId)).filter(
      (item) => item.id === territoryId,
    );
    if (matches.length > 1)
      return conflict(
        "O identificador territorial não é único nesta prefeitura.",
      );
    return matches[0] ?? null;
  }

  async listTerritories(
    municipalityId: string,
  ): Promise<readonly TerritoryRecord[]> {
    const territories = await this.list(municipalityId);
    return territories.map((territory) => ({
      id: territory.id,
      municipalityId,
      nome: territory.name,
    }));
  }

  async mapBounds(municipalityId: string): Promise<MapBoundsRecord | null> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const rows = await client.query(
        client.raw.sql`
        WITH geometries AS (
          SELECT geometria FROM public.bairro WHERE prefeitura_id = ${prefeituraId} AND geometria IS NOT NULL
          UNION ALL
          SELECT geometria FROM public.quarteirao WHERE prefeitura_id = ${prefeituraId} AND geometria IS NOT NULL
        ), extent AS (SELECT ST_Extent(geometria) AS box FROM geometries)
        SELECT to_char(ST_YMin(box), 'FM9999999990.0000000000') AS min_lat,
               to_char(ST_YMax(box), 'FM9999999990.0000000000') AS max_lat,
               to_char(ST_XMin(box), 'FM9999999990.0000000000') AS min_lon,
               to_char(ST_XMax(box), 'FM9999999990.0000000000') AS max_lon
          FROM extent WHERE box IS NOT NULL
      `
          .returnsRow({
            min_lat: "pg/text@1",
            max_lat: "pg/text@1",
            min_lon: "pg/text@1",
            max_lon: "pg/text@1",
          })
          .build(),
      );
      return boundsFrom(rows[0]);
    });
  }

  async listLocationEvents(
    municipalityId: string,
    filters: { agentIds?: readonly string[] } = {},
  ): Promise<readonly MunicipalAgentLocationEvent[]> {
    const prefeituraId = resolveDatabasePrefeituraId(municipalityId);
    return withPrismaTenant(municipalityId, async (client) => {
      const rows = await client.query(
        client.raw.sql`
        SELECT link.usuario_id AS agent_id,
               to_char(ST_Y(visit.posicao), 'FM9999999990.0000000000') AS latitude,
               to_char(ST_X(visit.posicao), 'FM9999999990.0000000000') AS longitude,
               to_char(visit.lancada_em AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS occurred_at,
               visit.ciclo_id AS cycle_id
          FROM public.visita AS visit
          JOIN public.vinculo_usuario AS link
            ON link.prefeitura_id = visit.prefeitura_id AND link.id = visit.autor_id
         WHERE visit.prefeitura_id = ${prefeituraId}
           AND visit.posicao IS NOT NULL AND visit.lancada_em IS NOT NULL
      `
          .returnsRow({
            agent_id: "pg/uuid@1",
            latitude: "pg/text@1",
            longitude: "pg/text@1",
            occurred_at: "pg/text@1",
            cycle_id: "pg/uuid@1",
          })
          .build(),
      );
      const allowed = filters.agentIds ? new Set(filters.agentIds) : undefined;
      return rows.flatMap((row) => {
        const agentId = text(row, "agent_id", "autor da visita");
        if (allowed && !allowed.has(agentId)) return [];
        const latitude = Number(row.latitude);
        const longitude = Number(row.longitude);
        const timestamp = text(row, "occurred_at", "data da visita");
        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          !Number.isFinite(Date.parse(timestamp))
        )
          return conflict("A posição ou data persistida da visita é inválida.");
        return [
          {
            municipalityId,
            agentId,
            latitude,
            longitude,
            timestamp,
            kind: "posicao" as const,
            ...(typeof row.cycle_id === "string"
              ? { cycleId: row.cycle_id }
              : {}),
          },
        ];
      });
    });
  }
}

export type { TerritoryKind };
