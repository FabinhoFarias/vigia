import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { StockProductRecord } from "../../domain/operational-stock-product";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };

export class RelationalMockStockRepository {
  constructor(private readonly database: InMemoryMockDatabase) {}

  async listProducts(municipalityId: string): Promise<StockProductRecord[]> {
    return this.database.relational
      .findMany<Row>("produto_insumo", municipalityId)
      .map((row) => this.toRecord(row));
  }

  async getProduct(municipalityId: string, productId: string) {
    const row = this.database.relational.findById<Row>(
      "produto_insumo",
      productId,
      municipalityId,
    );
    return row ? this.toRecord(row) : null;
  }

  private toRecord(row: Row): StockProductRecord {
    return {
      id: row.id,
      municipalityId: row.prefeitura_id,
      secretariaId: (row.secretariaId ?? row.secretaria_id) as
        | string
        | undefined,
      unidadeId: (row.unidadeId ?? row.unidade_responsavel_id) as
        | string
        | undefined,
      nome: String(row.nome ?? ""),
      saldo: Number(row.saldo ?? 0),
      unidade: String(row.unidade ?? ""),
    };
  }
}
