import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { Territory, TerritoryKind } from "../../domain/territory";
import type { TerritoryReader } from "../../application/territory-reader";
import type { TerritoryRecord } from "../../domain/operational-territory";
import { requireMunicipalityScope } from "../../../../database/mock/relational-memory-database";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };

export class RelationalMockTerritoryReader implements TerritoryReader {
  constructor(private readonly database: InMemoryMockDatabase) {}

  async list(
    municipalityId: string,
    kind?: TerritoryKind,
  ): Promise<Territory[]> {
    const rows: Row[] = [
      ...this.database.relational.findMany<Row>("bairro", municipalityId),
      ...this.database.relational.findMany<Row>("quarteirao", municipalityId),
      ...this.database.relational.findMany<Row>(
        "unidade_territorial",
        municipalityId,
      ),
    ];
    return rows
      .map((row) => this.toDomain(row))
      .filter((territory) => !kind || territory.kind === kind);
  }

  async get(
    municipalityId: string,
    territoryId: string,
  ): Promise<Territory | null> {
    for (const table of [
      "bairro",
      "quarteirao",
      "unidade_territorial",
    ] as const) {
      const row = this.database.relational.findById<Row>(
        table,
        territoryId,
        municipalityId,
      );
      if (row) return this.toDomain(row);
    }
    return null;
  }

  async listTerritories(municipalityId: string): Promise<TerritoryRecord[]> {
    requireMunicipalityScope(municipalityId);
    return this.database.api.territorios
      .filter((territory) => territory.municipalityId === municipalityId)
      .map((territory) => ({ ...territory }));
  }

  async mapBounds(municipalityId: string) {
    requireMunicipalityScope(municipalityId);
    return (
      this.database.mapBounds[
        municipalityId as keyof typeof this.database.mapBounds
      ] ?? null
    );
  }

  async listLocationEvents(
    municipalityId: string,
    filters: { agentIds?: readonly string[] } = {},
  ) {
    requireMunicipalityScope(municipalityId);
    const allowedAgents = filters.agentIds
      ? new Set(filters.agentIds)
      : undefined;
    return this.database.locationEvents.filter(
      (event) =>
        event.municipalityId === municipalityId &&
        (!allowedAgents || allowedAgents.has(event.agentId)),
    );
  }

  private toDomain(row: Row): Territory {
    const rawKind = String(
      row.tipo ?? (row.codigo_numero ? "QUARTEIRAO" : "BAIRRO"),
    ).toUpperCase();
    const kind: TerritoryKind = rawKind.includes("SETOR")
      ? "SETOR"
      : rawKind.includes("QUARTEIRAO")
        ? "QUARTEIRAO"
        : "BAIRRO";
    return {
      id: row.id,
      municipalityId: row.prefeitura_id,
      kind,
      code: String(
        row.codigo_local ?? row.codigo_numero ?? row.codigo ?? row.id,
      ),
      name: String(row.nome ?? row.nome_oficial ?? row.codigo_local ?? row.id),
      active: row.ativo !== false,
    };
  }
}
