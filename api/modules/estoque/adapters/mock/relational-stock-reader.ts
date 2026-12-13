import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { StockReader } from "../../application/stock-reader";
import type { StockProduct } from "../../domain/stock-product";

type Row = Record<string, unknown> & { id: string; prefeitura_id: string };

export class RelationalMockStockReader implements StockReader {
  constructor(private readonly database: InMemoryMockDatabase) {}

  listProducts(municipalityId: string): StockProduct[] {
    return this.database.relational
      .findMany<Row>("produto_insumo", municipalityId)
      .map((row) => this.toDomain(row));
  }

  getProduct(municipalityId: string, productId: string): StockProduct | null {
    const row = this.database.relational.findById<Row>(
      "produto_insumo",
      productId,
      municipalityId,
    );
    return row ? this.toDomain(row) : null;
  }

  private toDomain(row: Row): StockProduct {
    return {
      id: row.id,
      municipalityId: row.prefeitura_id,
      code: String(row.codigo ?? row.id),
      name: String(row.nome ?? row.codigo ?? row.id),
      unit: String(row.unidade ?? "unidade"),
      balance: Number(row.saldo ?? 0),
    };
  }
}
