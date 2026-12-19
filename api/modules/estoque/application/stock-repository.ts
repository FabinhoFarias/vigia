import type { StockProductRecord } from "../domain/operational-stock-product";
import type { OperationalRecord } from "../../../core/domain/operational-record";

export interface StockRepository {
  listProducts(municipalityId: string): Promise<readonly StockProductRecord[]>;
  getProduct(
    municipalityId: string,
    productId: string,
  ): Promise<StockProductRecord | null>;
  recordMovement(
    municipalityId: string,
    actorId: string,
    product: Record<string, unknown>,
    input: Record<string, unknown>,
  ): Promise<OperationalRecord | null>;
  listMovements(municipalityId: string): Promise<readonly OperationalRecord[]>;
}
