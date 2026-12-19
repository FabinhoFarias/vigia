import type { InMemoryMockDatabase } from "../../../../database/mock/create-mock-database";
import type { OperationalRecord } from "../../../../core/domain/operational-record";
import type { StockRepository } from "../../application/stock-repository";
import { RelationalMockStockRepository } from "./relational-mock-stock-repository";
import { RelationalOperationalWorkflowStore } from "../../../../database/mock/relational-operational-workflow-store";

export class RelationalMockStockOperationsRepository
  implements StockRepository
{
  private readonly reader: RelationalMockStockRepository;
  private readonly writer: RelationalOperationalWorkflowStore;
  constructor(database: InMemoryMockDatabase) {
    this.reader = new RelationalMockStockRepository(database);
    this.writer = new RelationalOperationalWorkflowStore(database);
  }
  listProducts(municipalityId: string) {
    return this.reader.listProducts(municipalityId);
  }
  getProduct(municipalityId: string, productId: string) {
    return this.reader.getProduct(municipalityId, productId);
  }
  async recordMovement(
    municipalityId: string,
    actorId: string,
    product: Record<string, unknown>,
    input: Record<string, unknown>,
  ): Promise<OperationalRecord | null> {
    return this.writer.recordStockMovement(
      product,
      input,
      municipalityId,
      actorId,
    );
  }
  async listMovements(
    municipalityId: string,
  ): Promise<readonly OperationalRecord[]> {
    return this.writer.stockMovements(municipalityId);
  }
}
