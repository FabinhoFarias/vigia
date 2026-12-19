import type { StockProductRecord } from "../domain/operational-stock-product";
import type {
  RecordStockMovementInput,
  StockMovementRecord,
} from "./stock-contracts";

export interface StockRepository {
  listProducts(municipalityId: string): Promise<readonly StockProductRecord[]>;
  getProduct(
    municipalityId: string,
    productId: string,
  ): Promise<StockProductRecord | null>;
  recordMovement(
    municipalityId: string,
    actorId: string,
    product: StockProductRecord,
    input: RecordStockMovementInput,
  ): Promise<StockMovementRecord | null>;
  listMovements(
    municipalityId: string,
  ): Promise<readonly StockMovementRecord[]>;
}
