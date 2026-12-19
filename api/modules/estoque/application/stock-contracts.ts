import type {
  StockMovementKind,
  StockProductRecord,
} from "../domain/operational-stock-product";

export interface RecordStockMovementInput {
  produtoId: string;
  tipo: StockMovementKind;
  quantidade: number;
  data?: string;
  observacao?: string;
}

export interface StockMovementRecord {
  id: string;
  prefeitura_id?: string;
  municipalityId: string;
  produto_id?: string;
  produtoId?: string;
  autor_id?: string;
  tipo: StockMovementKind;
  quantidade: number;
  saldoAnterior: number;
  saldoAtual: number;
  unidade: string;
  observacao?: string;
  data: string;
  secretariaId?: string;
  unidadeId?: string;
  criadoPor?: string;
  criadoEm?: string;
  origem?: string;
}

export interface InventoryOperations {
  recordStockMovement(
    product: StockProductRecord,
    input: RecordStockMovementInput,
    municipalityId: string,
    actorId: string,
  ): Promise<StockMovementRecord | null>;
  stockMovements(municipalityId: string): Promise<StockMovementRecord[]>;
}
