import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { Territory, TerritoryKind } from "../../domain/territory";
import type { TerritoryReader } from "../../application/territory-reader";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };

export class RelationalMockTerritoryReader implements TerritoryReader {
  constructor(private readonly database: InMemoryMockDatabase) {}

  list(municipalityId: string, kind?: TerritoryKind): Territory[] {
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

  get(municipalityId: string, territoryId: string): Territory | null {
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
