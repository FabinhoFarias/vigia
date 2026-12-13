import type { StockProduct } from "../domain/stock-product";

export interface StockReader {
  listProducts(municipalityId: string): StockProduct[];
  getProduct(municipalityId: string, productId: string): StockProduct | null;
}
